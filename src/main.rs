mod feed;
mod progress;
mod runner;

use serde::Deserialize;
use std::fs;
use std::io::Read;
use std::net::TcpListener;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::Arc;
use std::thread::{self, JoinHandle};
use tiny_http::{Header, Method, Request, Response, Server, StatusCode};

const MAX_REQUEST_BYTES: u64 = 256 * 1024;
const DEFAULT_PORT: u16 = 8765;

#[derive(Clone)]
struct AppPaths {
    web: PathBuf,
    content: PathBuf,
}

#[derive(Deserialize)]
struct CheckRequest {
    problem_id: String,
    code: String,
    mode: Option<String>,
}

#[derive(Deserialize)]
struct SaveSolutionRequest {
    code: String,
}

pub struct ServerHandle {
    url: String,
    server: Arc<Server>,
    request_thread: Option<JoinHandle<()>>,
}

impl ServerHandle {
    pub fn url(&self) -> &str {
        &self.url
    }

    pub fn stop(mut self) {
        self.server.unblock();
        if let Some(request_thread) = self.request_thread.take() {
            let _ = request_thread.join();
        }
    }

    fn wait(mut self) {
        if let Some(request_thread) = self.request_thread.take() {
            let _ = request_thread.join();
        }
    }
}

impl Drop for ServerHandle {
    fn drop(&mut self) {
        self.server.unblock();
    }
}

fn main() {
    if let Err(error) = run() {
        eprintln!("Logits could not start: {error}");
        std::process::exit(1);
    }
}

fn run() -> Result<(), Box<dyn std::error::Error>> {
    let mut requested_port = DEFAULT_PORT;
    let mut port_explicit = false;
    let mut open_browser = true;
    let mut args = std::env::args().skip(1);
    while let Some(arg) = args.next() {
        match arg.as_str() {
            "--port" => {
                requested_port = args.next().ok_or("--port needs a number")?.parse::<u16>()?;
                port_explicit = true;
            }
            "--no-browser" => open_browser = false,
            "--help" | "-h" => {
                println!(
                    "Logits local learning app\n\nUsage: logits [--port NUMBER] [--no-browser]\n\nDefaults to port {DEFAULT_PORT} (falls back to an available port if busy). Port 0 selects an available local port."
                );
                return Ok(());
            }
            other => return Err(format!("Unknown option: {other}").into()),
        }
    }

    let server = start_server(requested_port, port_explicit, None)?;
    let url = server.url().to_string();

    println!("Logits is running at {url}");
    println!("Press Ctrl+C to stop it.");
    if open_browser {
        open_url(&url);
    }
    server.wait();
    Ok(())
}

pub fn start_server(
    requested_port: u16,
    port_explicit: bool,
    resource_root: Option<PathBuf>,
) -> Result<ServerHandle, Box<dyn std::error::Error>> {
    let paths = if let Some(root) = resource_root {
        paths_from_root(&root).ok_or_else(|| {
            format!(
                "The application resources are missing web/ and content/: {}",
                root.display()
            )
        })?
    } else {
        locate_app_paths()?
    };
    let user_data_dir = locate_user_data_dir();
    let progress_store = user_data_dir.clone().map(progress::ProgressStore::new);
    if progress_store.is_none() {
        eprintln!(
            "Local progress vault is unavailable (set LOGITS_USER_DATA_DIR to choose a folder)."
        );
    }
    let content_feed = feed::ContentFeed::from_env(paths.content.clone(), user_data_dir);
    if std::env::var_os("LOGITS_DISABLE_AUTO_SYNC").is_none() {
        let feed_bg = content_feed.clone();
        thread::spawn(move || {
            let result = feed_bg.sync_now();
            if result.updated_count > 0 {
                println!(
                    "Content feed updated {} problem(s) to v{}.",
                    result.updated_count,
                    result.remote_version.unwrap_or(0)
                );
            }
        });
    }
    if let Err(error) = runner::prepare_runtime() {
        eprintln!("Python runtime setup is not ready: {error}");
        eprintln!(
            "Logits will start, but code execution will be unavailable until Wasmer can download Python once."
        );
    }
    let listener = bind_server(requested_port, port_explicit)?;
    let address = listener.local_addr()?;
    let expected_host = address.to_string();
    let expected_origin = format!("http://{expected_host}");
    let server = Arc::new(
        Server::from_listener(listener, None)
            .map_err(|error| format!("Could not start the local HTTP server: {error}"))?,
    );
    let url = format!("http://127.0.0.1:{}/", address.port());

    let server_loop = Arc::clone(&server);
    let request_thread = thread::spawn(move || {
        for request in server_loop.incoming_requests() {
            let paths = paths.clone();
            let progress_store = progress_store.clone();
            let content_feed = content_feed.clone();
            let expected_host = expected_host.clone();
            let expected_origin = expected_origin.clone();
            thread::spawn(move || {
                handle_request(
                    request,
                    paths,
                    progress_store,
                    content_feed,
                    &expected_host,
                    &expected_origin,
                )
            });
        }
    });

    Ok(ServerHandle {
        url,
        server,
        request_thread: Some(request_thread),
    })
}

fn bind_server(requested_port: u16, port_explicit: bool) -> std::io::Result<TcpListener> {
    match TcpListener::bind(("127.0.0.1", requested_port)) {
        Ok(listener) => Ok(listener),
        Err(error)
            if !port_explicit
                && requested_port != 0
                && error.kind() == std::io::ErrorKind::AddrInUse =>
        {
            TcpListener::bind(("127.0.0.1", 0))
        }
        Err(error) => Err(error),
    }
}

fn locate_user_data_dir() -> Option<PathBuf> {
    if let Some(dir) = std::env::var_os("LOGITS_USER_DATA_DIR") {
        Some(PathBuf::from(dir))
    } else {
        runner::default_data_dir().ok()
    }
}

fn locate_app_paths() -> Result<AppPaths, Box<dyn std::error::Error>> {
    if let Some(root) = std::env::var_os("LOGITS_DATA_DIR") {
        let root = PathBuf::from(root);
        return paths_from_root(&root).ok_or_else(|| {
            format!(
                "LOGITS_DATA_DIR does not contain web/ and content/: {}",
                root.display()
            )
            .into()
        });
    }

    let executable = std::env::current_exe()?;
    let executable_dir = executable.parent().unwrap_or_else(|| Path::new("."));
    for root in [
        executable_dir.to_path_buf(),
        executable_dir.join(".."),
        PathBuf::from(env!("CARGO_MANIFEST_DIR")),
        std::env::current_dir()?,
    ] {
        if let Some(paths) = paths_from_root(&root) {
            return Ok(paths);
        }
    }
    Err("Could not find the app's web/ and content/ folders. Run from the project root or set LOGITS_DATA_DIR.".into())
}

fn paths_from_root(root: &Path) -> Option<AppPaths> {
    let root = root.canonicalize().ok()?;
    let web = root.join("web");
    let content = root.join("content");
    (web.join("index.html").is_file() && content.join("problems").is_dir())
        .then_some(AppPaths { web, content })
}

fn open_url(url: &str) {
    #[cfg(target_os = "windows")]
    let result = Command::new("cmd").args(["/C", "start", "", url]).spawn();
    #[cfg(target_os = "macos")]
    let result = Command::new("open").arg(url).spawn();
    #[cfg(all(unix, not(target_os = "macos")))]
    let result = Command::new("xdg-open").arg(url).spawn();

    if let Err(error) = result {
        eprintln!("Could not open a browser automatically: {error}");
        println!("Open this address in your browser: {url}");
    }
}

fn handle_request(
    mut request: Request,
    paths: AppPaths,
    progress_store: Option<progress::ProgressStore>,
    content_feed: feed::ContentFeed,
    expected_host: &str,
    expected_origin: &str,
) {
    let method = request.method().clone();
    let url = request.url().split('?').next().unwrap_or("/").to_string();

    let host_ok = request.headers().iter().any(|header| {
        header.field.as_str().as_str().eq_ignore_ascii_case("host")
            && header.value.as_str().eq_ignore_ascii_case(expected_host)
    });
    let origin_ok = request.headers().iter().find_map(|header| {
        header
            .field
            .as_str()
            .as_str()
            .eq_ignore_ascii_case("origin")
            .then(|| header.value.as_str())
    });
    if !host_ok || origin_ok.is_some_and(|origin| origin != expected_origin) {
        respond_error(
            request,
            StatusCode(403),
            "This local app only accepts requests from its own browser page.",
        );
        return;
    }

    if method == Method::Get && url == "/api/health" {
        respond_json(
            request,
            StatusCode(200),
            serde_json::json!({"ok": true, "app": "logits"}),
        );
        return;
    }

    if method == Method::Get && url == "/api/content/status" {
        match serde_json::to_value(content_feed.status()) {
            Ok(value) => respond_json(request, StatusCode(200), value),
            Err(error) => respond_error(request, StatusCode(500), &error.to_string()),
        }
        return;
    }

    if method == Method::Post && url == "/api/content/sync" {
        let result = content_feed.sync_now();
        let status = if result.ok {
            StatusCode(200)
        } else {
            StatusCode(502)
        };
        match serde_json::to_value(result) {
            Ok(value) => respond_json(request, status, value),
            Err(error) => respond_error(request, StatusCode(500), &error.to_string()),
        }
        return;
    }

    if method == Method::Get && url == "/api/problems" {
        let list = feed::load_problem_list_merged(&paths.content, content_feed.overlay_root());
        match list {
            Ok(problems) => respond_json(
                request,
                StatusCode(200),
                serde_json::json!({"problems": problems}),
            ),
            Err(error) => respond_error(request, StatusCode(500), &error),
        }
        return;
    }

    if method == Method::Get && url.starts_with("/api/problems/") {
        let id = url.trim_start_matches("/api/problems/");
        if !safe_id(id) {
            respond_error(request, StatusCode(400), "Invalid problem id.");
            return;
        }
        match feed::load_problem_merged(&paths.content, content_feed.overlay_root(), id) {
            Ok(problem) => respond_json(request, StatusCode(200), problem),
            Err(error) => respond_error(request, StatusCode(404), &error),
        }
        return;
    }

    if url == "/api/progress" {
        let Some(store) = progress_store.as_ref() else {
            respond_error(
                request,
                StatusCode(503),
                "Local progress vault is unavailable.",
            );
            return;
        };
        if method == Method::Get {
            match store.load() {
                Ok(data) => match serde_json::to_value(data) {
                    Ok(value) => respond_json(request, StatusCode(200), value),
                    Err(error) => respond_error(request, StatusCode(500), &error.to_string()),
                },
                Err(error) => respond_error(request, StatusCode(500), &error),
            }
            return;
        }
        if method == Method::Post {
            let body = match read_body(&mut request) {
                Ok(body) => body,
                Err(error) => {
                    respond_error(request, StatusCode(400), &error);
                    return;
                }
            };
            match serde_json::from_str::<progress::ProgressPatch>(&body) {
                Ok(patch) => match store.merge_and_save(&patch) {
                    Ok(data) => match serde_json::to_value(data) {
                        Ok(value) => respond_json(request, StatusCode(200), value),
                        Err(error) => respond_error(request, StatusCode(500), &error.to_string()),
                    },
                    Err(error) => respond_error(request, StatusCode(500), &error),
                },
                Err(error) => {
                    respond_error(request, StatusCode(400), &format!("Invalid JSON: {error}"))
                }
            }
            return;
        }
        respond_error(request, StatusCode(405), "Method not allowed.");
        return;
    }

    if url.starts_with("/api/solutions/") {
        let id = url.trim_start_matches("/api/solutions/");
        if !safe_id(id) {
            respond_error(request, StatusCode(400), "Invalid problem id.");
            return;
        }
        let Some(store) = progress_store.as_ref() else {
            respond_error(
                request,
                StatusCode(503),
                "Local progress vault is unavailable.",
            );
            return;
        };
        if method == Method::Get {
            match store.load_solution(id) {
                Ok(code) => respond_json(
                    request,
                    StatusCode(200),
                    serde_json::json!({ "problem_id": id, "code": code }),
                ),
                Err(error) => respond_error(request, StatusCode(500), &error),
            }
            return;
        }
        if method == Method::Put {
            let body = match read_body(&mut request) {
                Ok(body) => body,
                Err(error) => {
                    respond_error(request, StatusCode(400), &error);
                    return;
                }
            };
            match serde_json::from_str::<SaveSolutionRequest>(&body) {
                Ok(payload) => match store.save_solution(id, &payload.code) {
                    Ok(()) => respond_json(
                        request,
                        StatusCode(200),
                        serde_json::json!({ "ok": true, "problem_id": id }),
                    ),
                    Err(error) => respond_error(request, StatusCode(500), &error),
                },
                Err(error) => {
                    respond_error(request, StatusCode(400), &format!("Invalid JSON: {error}"))
                }
            }
            return;
        }
        if method == Method::Delete {
            match store.delete_solution(id) {
                Ok(()) => respond_json(
                    request,
                    StatusCode(200),
                    serde_json::json!({ "ok": true, "problem_id": id }),
                ),
                Err(error) => respond_error(request, StatusCode(500), &error),
            }
            return;
        }
        respond_error(request, StatusCode(405), "Method not allowed.");
        return;
    }

    if method == Method::Post && url == "/api/check" {
        let body = match read_body(&mut request) {
            Ok(body) => body,
            Err(error) => {
                respond_error(request, StatusCode(400), &error);
                return;
            }
        };
        match serde_json::from_str::<CheckRequest>(&body) {
            Ok(check) if safe_id(&check.problem_id) && !check.code.is_empty() => {
                let response = check_solution(
                    &paths.content,
                    content_feed.overlay_root(),
                    check,
                    progress_store.as_ref(),
                );
                let status = if response.get("error").is_some() {
                    StatusCode(400)
                } else {
                    StatusCode(200)
                };
                respond_json(request, status, response);
            }
            Ok(_) => respond_error(
                request,
                StatusCode(400),
                "Problem id or code is empty/invalid.",
            ),
            Err(error) => {
                respond_error(request, StatusCode(400), &format!("Invalid JSON: {error}"))
            }
        }
        return;
    }

    if method != Method::Get {
        respond_error(request, StatusCode(405), "Method not allowed.");
        return;
    }

    serve_static(request, &paths.web, &url);
}

fn read_body(request: &mut Request) -> Result<String, String> {
    let mut body = String::new();
    request
        .as_reader()
        .take(MAX_REQUEST_BYTES)
        .read_to_string(&mut body)
        .map_err(|error| format!("Could not read request: {error}"))?;
    Ok(body)
}

fn safe_id(id: &str) -> bool {
    !id.is_empty()
        && id
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
}

fn check_solution(
    content: &Path,
    overlay_root: Option<&Path>,
    check: CheckRequest,
    progress_store: Option<&progress::ProgressStore>,
) -> serde_json::Value {
    let problem = match feed::load_problem_merged(content, overlay_root, &check.problem_id) {
        Ok(problem) => problem,
        Err(error) => return serde_json::json!({"error": error}),
    };
    let test_cases = problem["test_cases"]
        .as_array()
        .cloned()
        .unwrap_or_default();
    let examples_only = check.mode.as_deref() == Some("examples");
    let selected: Vec<_> = test_cases
        .into_iter()
        .filter(|case| !examples_only || case["visibility"] == "example")
        .collect();

    if selected.is_empty() {
        return serde_json::json!({"error": "This problem has no test cases."});
    }

    let inputs: Vec<String> = selected
        .iter()
        .map(|case| case["input"].as_str().unwrap_or("").to_string())
        .collect();
    let executions = match runner::run_python_cases(&check.code, &inputs) {
        Ok(executions) => executions,
        Err(error) => return serde_json::json!({"error": error}),
    };
    let mut results = Vec::with_capacity(selected.len());
    let mut passed = 0usize;
    for (index, case) in selected.iter().enumerate() {
        let run = &executions[index];
        let expected = case["expected"].as_str().unwrap_or("");
        let visible = case["visibility"] == "example";
        let correct = normalize(&run.stdout) == normalize(expected) && run.exit_code == 0;
        if correct {
            passed += 1;
        }
        let mut item = serde_json::json!({
            "label": if visible { format!("Example {}", index + 1) } else { format!("Test {}", index + 1) },
            "passed": correct,
            "visible": visible,
            "output": run.stdout,
            "error": run.stderr,
            "exit_code": run.exit_code
        });
        if visible {
            item["input"] =
                serde_json::Value::String(case["input"].as_str().unwrap_or("").to_string());
            item["expected"] = serde_json::Value::String(expected.to_string());
        }
        results.push(item);
    }

    let count = results.len();
    let all_passed = passed == count && count > 0;
    if all_passed && !examples_only {
        if let Some(store) = progress_store {
            if let Err(error) = store.mark_solved(&check.problem_id) {
                eprintln!(
                    "Could not save solved progress for {}: {error}",
                    check.problem_id
                );
            }
            if let Err(error) = store.save_solution(&check.problem_id, &check.code) {
                eprintln!(
                    "Could not save accepted solution for {}: {error}",
                    check.problem_id
                );
            }
        }
    }
    serde_json::json!({
        "passed": all_passed,
        "passed_count": passed,
        "total_count": count,
        "results": results
    })
}

fn normalize(output: &str) -> String {
    output.replace("\r\n", "\n").trim().to_string()
}

fn serve_static(request: Request, web: &Path, url: &str) {
    let relative = if url == "/" {
        "index.html"
    } else {
        url.trim_start_matches('/')
    };
    let Some(path) = safe_static_path(web, relative) else {
        respond_error(request, StatusCode(404), "Not found.");
        return;
    };
    match fs::read(&path) {
        Ok(bytes) => {
            let content_type = match path
                .extension()
                .and_then(|extension| extension.to_str())
                .unwrap_or("")
            {
                "html" => "text/html; charset=utf-8",
                "css" => "text/css; charset=utf-8",
                "js" => "application/javascript; charset=utf-8",
                "svg" => "image/svg+xml",
                "png" => "image/png",
                "jpg" | "jpeg" => "image/jpeg",
                "json" => "application/json; charset=utf-8",
                _ => "application/octet-stream",
            };
            let response = Response::from_data(bytes)
                .with_header(Header::from_bytes("Content-Type", content_type).unwrap());
            let _ = request.respond(response);
        }
        Err(_) => respond_error(request, StatusCode(404), "Not found."),
    }
}

fn safe_static_path(web: &Path, relative: &str) -> Option<PathBuf> {
    if relative.is_empty()
        || relative.contains('\\')
        || relative
            .split('/')
            .any(|part| part == ".." || part.is_empty())
    {
        return None;
    }
    let path = web.join(relative).canonicalize().ok()?;
    path.starts_with(web).then_some(path)
}

fn respond_json(request: Request, status: StatusCode, value: serde_json::Value) {
    let response = Response::from_string(value.to_string())
        .with_status_code(status)
        .with_header(Header::from_bytes("Content-Type", "application/json; charset=utf-8").unwrap())
        .with_header(
            Header::from_bytes("Cache-Control", "no-store, no-cache, must-revalidate").unwrap(),
        );
    let _ = request.respond(response);
}

fn respond_error(request: Request, status: StatusCode, message: &str) {
    respond_json(request, status, serde_json::json!({"error": message}));
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn bind_server_falls_back_when_default_port_is_busy() {
        let occupied = TcpListener::bind(("127.0.0.1", 0)).expect("bind occupied port");
        let port = occupied.local_addr().unwrap().port();

        let fallback = bind_server(port, false).expect("fallback to port 0");
        assert_ne!(fallback.local_addr().unwrap().port(), port);

        assert!(bind_server(port, true).is_err());
    }
}
