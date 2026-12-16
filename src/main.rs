mod runner;

use serde::Deserialize;
use std::fs;
use std::io::Read;
use std::net::TcpListener;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::thread;
use tiny_http::{Header, Method, Request, Response, Server, StatusCode};

const MAX_REQUEST_BYTES: u64 = 256 * 1024;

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

fn main() {
    if let Err(error) = run() {
        eprintln!("Logits could not start: {error}");
        std::process::exit(1);
    }
}

fn run() -> Result<(), Box<dyn std::error::Error>> {
    let mut requested_port = 0u16;
    let mut open_browser = true;
    let mut args = std::env::args().skip(1);
    while let Some(arg) = args.next() {
        match arg.as_str() {
            "--port" => {
                requested_port = args.next().ok_or("--port needs a number")?.parse::<u16>()?;
            }
            "--no-browser" => open_browser = false,
            "--help" | "-h" => {
                println!(
                    "Logits local learning app\n\nUsage: logits [--port NUMBER] [--no-browser]\n\nPort 0 (the default) selects an available local port."
                );
                return Ok(());
            }
            other => return Err(format!("Unknown option: {other}").into()),
        }
    }

    let paths = locate_app_paths()?;
    let listener = TcpListener::bind(("127.0.0.1", requested_port))?;
    let address = listener.local_addr()?;
    let expected_host = address.to_string();
    let expected_origin = format!("http://{expected_host}");
    let server = Server::from_listener(listener, None)
        .map_err(|error| format!("Could not start the local HTTP server: {error}"))?;
    let url = format!("http://127.0.0.1:{}/", address.port());

    println!("Logits is running at {url}");
    println!("Press Ctrl+C to stop it.");
    if open_browser {
        open_url(&url);
    }

    for request in server.incoming_requests() {
        let paths = paths.clone();
        let expected_host = expected_host.clone();
        let expected_origin = expected_origin.clone();
        thread::spawn(move || handle_request(request, paths, &expected_host, &expected_origin));
    }
    Ok(())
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

    if method == Method::Get && url == "/api/problems" {
        let list = load_problem_list(&paths.content);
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
        match load_problem(&paths.content, id) {
            Ok(problem) => respond_json(request, StatusCode(200), problem),
            Err(error) => respond_error(request, StatusCode(404), &error),
        }
        return;
    }

    if method == Method::Post && url == "/api/check" {
        let mut body = String::new();
        let read_result = request
            .as_reader()
            .take(MAX_REQUEST_BYTES)
            .read_to_string(&mut body);
        if let Err(error) = read_result {
            respond_error(
                request,
                StatusCode(400),
                &format!("Could not read request: {error}"),
            );
            return;
        }
        match serde_json::from_str::<CheckRequest>(&body) {
            Ok(check) if safe_id(&check.problem_id) && !check.code.is_empty() => {
                let response = check_solution(&paths.content, check);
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

fn safe_id(id: &str) -> bool {
    !id.is_empty()
        && id
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
}

fn load_problem(content: &Path, id: &str) -> Result<serde_json::Value, String> {
    let path = problem_path(content, id);
    let data = fs::read_to_string(&path).map_err(|_| format!("Problem '{id}' was not found."))?;
    serde_json::from_str(&data).map_err(|error| format!("Could not read problem '{id}': {error}"))
}

fn problem_path(content: &Path, id: &str) -> PathBuf {
    let folder_path = content.join("problems").join(id).join("problem.json");
    if folder_path.is_file() {
        folder_path
    } else {
        content.join("problems").join(format!("{id}.json"))
    }
}

fn load_problem_list(content: &Path) -> Result<Vec<serde_json::Value>, String> {
    let mut results = Vec::new();
    let entries = fs::read_dir(content.join("problems"))
        .map_err(|error| format!("Could not read the problem folder: {error}"))?;
    for entry in entries.flatten() {
        let path = entry.path();
        let problem_file = if path.is_dir() {
            let candidate = path.join("problem.json");
            candidate.is_file().then_some(candidate)
        } else if path.extension().is_some_and(|extension| extension == "json") {
            Some(path)
        } else {
            None
        };

        if let Some(problem_file) = problem_file {
            if let Ok(data) = fs::read_to_string(problem_file) {
                if let Ok(problem) = serde_json::from_str::<serde_json::Value>(&data) {
                    let level = problem
                        .get("level")
                        .cloned()
                        .or_else(|| problem.get("difficulty").cloned())
                        .unwrap_or(serde_json::Value::Null);
                    results.push(serde_json::json!({
                        "id": problem["id"],
                        "title": problem["title"],
                        "level": level
                    }));
                }
            }
        }
    }
    results.sort_by(|a, b| a["title"].as_str().cmp(&b["title"].as_str()));
    Ok(results)
}

fn check_solution(content: &Path, check: CheckRequest) -> serde_json::Value {
    let problem = match load_problem(content, &check.problem_id) {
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

    let mut results = Vec::with_capacity(selected.len());
    let mut passed = 0usize;
    for (index, case) in selected.iter().enumerate() {
        let input = case["input"].as_str().unwrap_or("");
        let expected = case["expected"].as_str().unwrap_or("");
        let visible = case["visibility"] == "example";
        match runner::run_python(&check.code, input) {
            Ok(run) => {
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
                    item["input"] = serde_json::Value::String(input.to_string());
                    item["expected"] = serde_json::Value::String(expected.to_string());
                }
                results.push(item);
            }
            Err(error) => {
                results.push(serde_json::json!({
                    "label": if visible { format!("Example {}", index + 1) } else { format!("Test {}", index + 1) },
                    "passed": false,
                    "visible": visible,
                    "output": "",
                    "error": error,
                    "exit_code": -1
                }));
                break;
            }
        }
    }

    let count = results.len();
    serde_json::json!({
        "passed": passed == count && count > 0,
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
        .with_header(
            Header::from_bytes("Content-Type", "application/json; charset=utf-8").unwrap(),
        )
        .with_header(
            Header::from_bytes("Cache-Control", "no-store, no-cache, must-revalidate").unwrap(),
        );
    let _ = request.respond(response);
}

fn respond_error(request: Request, status: StatusCode, message: &str) {
    respond_json(request, status, serde_json::json!({"error": message}));
}
