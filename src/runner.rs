use serde::{Deserialize, Serialize};
use std::fs;
use std::io::Read;
use std::process::{Command, Stdio};
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::thread;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

const PYTHON_PACKAGE: &str = "python/python@=3.13.18";
const MAX_OUTPUT_BYTES: usize = 1024 * 1024;
const PER_CASE_LIMIT: Duration = Duration::from_secs(15);
static RUNTIME_READY: std::sync::OnceLock<Result<(), String>> = std::sync::OnceLock::new();
static RUN_ID: AtomicUsize = AtomicUsize::new(0);

struct TempRunDir(std::path::PathBuf);

impl Drop for TempRunDir {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct RunOutput {
    pub stdout: String,
    pub stderr: String,
    pub exit_code: i32,
}

#[derive(Serialize)]
struct BatchRequest<'a> {
    code: &'a str,
    inputs: &'a [String],
}

pub fn prepare_runtime() -> Result<(), String> {
    RUNTIME_READY.get_or_init(prepare_runtime_once).clone()
}

fn prepare_runtime_once() -> Result<(), String> {
    let wasmer = locate_wasmer()?;
    let mut command = Command::new(wasmer);
    add_cache_args(&mut command);
    command.args(["run", "--offline", PYTHON_PACKAGE, "--", "-c", "pass"]);
    let status = command.status();
    if status.as_ref().is_ok_and(|status| status.success()) {
        return Ok(());
    }

    // A cache miss is the one allowed setup download. All learner runs are offline.
    let wasmer = locate_wasmer()?;
    let mut command = Command::new(wasmer);
    add_cache_args(&mut command);
    command
        .args(["run", PYTHON_PACKAGE, "--", "-c", "print(1 + 1)"])
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::piped());
    let output = command.output().map_err(|error| {
        format!(
            "Could not prepare the local Python runtime: {error}. Check Wasmer directly with `wasmer run {PYTHON_PACKAGE} -- -c \"print(1 + 1)\"`."
        )
    })?;
    if output.status.success() {
        Ok(())
    } else {
        Err(format!(
            "Python runtime setup failed ({}): {}. Check Wasmer directly with `wasmer run {PYTHON_PACKAGE} -- -c \"print(1 + 1)\"`.",
            output.status,
            String::from_utf8_lossy(&output.stderr).trim()
        ))
    }
}

pub fn run_python_cases(code: &str, inputs: &[String]) -> Result<Vec<RunOutput>, String> {
    prepare_runtime()?;
    if inputs.is_empty() {
        return Err("No test cases were provided.".to_string());
    }
    let wasmer = locate_wasmer()?;
    let temp_dir = TempRunDir(create_run_directory()?);
    let workspace = &temp_dir.0;
    let request_path = workspace.join("request.json");
    let harness_path = workspace.join("harness.py");
    let request = serde_json::to_vec(&BatchRequest { code, inputs })
        .map_err(|error| format!("Could not prepare execution request: {error}"))?;
    fs::write(&request_path, request)
        .map_err(|error| format!("Could not save execution request: {error}"))?;
    fs::write(&harness_path, PYTHON_HARNESS)
        .map_err(|error| format!("Could not save Python harness: {error}"))?;

    let mut command = Command::new(wasmer);
    add_cache_args(&mut command);
    let mut child = command
        .args([
            "run",
            "--offline",
            "--volume",
            ".:/workspace",
            PYTHON_PACKAGE,
            "--",
            "/workspace/harness.py",
            "/workspace/request.json",
        ])
        .current_dir(workspace)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|error| format!("Could not start the cached Python worker: {error}"))?;

    let stdout = child.stdout.take().expect("stdout was piped");
    let stderr = child.stderr.take().expect("stderr was piped");
    let too_much_output = Arc::new(AtomicBool::new(false));
    let total_output = Arc::new(AtomicUsize::new(0));
    let out_thread = read_thread(stdout, total_output.clone(), too_much_output.clone());
    let err_thread = read_thread(stderr, total_output, too_much_output.clone());
    let timeout = PER_CASE_LIMIT.saturating_mul(inputs.len().min(u32::MAX as usize) as u32);
    let started = Instant::now();
    let status = loop {
        if too_much_output.load(Ordering::Relaxed) {
            let _ = child.kill();
            let _ = child.wait();
            return Err("Program stopped: output exceeded the 1 MB limit.".to_string());
        }
        if started.elapsed() >= timeout {
            let _ = child.kill();
            let _ = child.wait();
            return Err("Time limit exceeded. Check for an infinite loop.".to_string());
        }
        match child.try_wait() {
            Ok(Some(status)) => break status,
            Ok(None) => thread::sleep(Duration::from_millis(10)),
            Err(error) => {
                let _ = child.kill();
                let _ = child.wait();
                return Err(format!("Could not wait for Python worker: {error}"));
            }
        }
    };
    let stdout = out_thread
        .join()
        .map_err(|_| "Could not read worker output.")?;
    let stderr = err_thread
        .join()
        .map_err(|_| "Could not read worker errors.")?;
    if !status.success() {
        return Err(format!(
            "Python worker failed: {}",
            String::from_utf8_lossy(&stderr).trim()
        ));
    }
    serde_json::from_slice(&stdout).map_err(|error| {
        format!(
            "Python worker returned invalid results: {error}; {}",
            String::from_utf8_lossy(&stderr).trim()
        )
    })
}

fn add_cache_args(command: &mut Command) {
    if let Some(home) = std::env::var_os("USERPROFILE").or_else(|| std::env::var_os("HOME")) {
        let wasmer_dir = std::path::PathBuf::from(home).join(".wasmer");
        let cache_dir = wasmer_dir.join("cache");
        command.env("WASMER_DIR", wasmer_dir);
        command.env("WASMER_CACHE_DIR", cache_dir);
    }
}

fn read_thread<R: Read + Send + 'static>(
    reader: R,
    total: Arc<AtomicUsize>,
    overflow: Arc<AtomicBool>,
) -> thread::JoinHandle<Vec<u8>> {
    thread::spawn(move || read_bounded(reader, total, overflow))
}

fn read_bounded(
    mut reader: impl Read,
    total: Arc<AtomicUsize>,
    overflow: Arc<AtomicBool>,
) -> Vec<u8> {
    let mut collected = Vec::new();
    let mut chunk = [0u8; 8192];
    loop {
        match reader.read(&mut chunk) {
            Ok(0) | Err(_) => break,
            Ok(count) => {
                let previous = total.fetch_add(count, Ordering::Relaxed);
                let remaining = MAX_OUTPUT_BYTES.saturating_sub(previous);
                collected.extend_from_slice(&chunk[..count.min(remaining)]);
                if count > remaining {
                    overflow.store(true, Ordering::Relaxed);
                }
            }
        }
    }
    collected
}

fn locate_wasmer() -> Result<std::path::PathBuf, String> {
    if let Some(path) = std::env::var_os("LOGITS_WASMER") {
        let path = std::path::PathBuf::from(path);
        if path.is_file() {
            return Ok(path);
        }
        return Err(format!(
            "LOGITS_WASMER does not point to a file: {}",
            path.display()
        ));
    }
    let executable = if cfg!(windows) {
        "wasmer.exe"
    } else {
        "wasmer"
    };
    if let Ok(app) = std::env::current_exe() {
        if let Some(dir) = app.parent() {
            let bundled = dir
                .join("tools")
                .join("wasmer")
                .join("bin")
                .join(executable);
            if bundled.is_file() {
                return Ok(bundled);
            }
        }
    }
    if let Some(path) = std::env::var_os("PATH") {
        for directory in std::env::split_paths(&path) {
            let candidate = directory.join(executable);
            if candidate.is_file() {
                return Ok(candidate);
            }
        }
    }
    #[cfg(windows)]
    for root in [
        std::env::var_os("ProgramFiles(x86)"),
        std::env::var_os("ProgramFiles"),
    ]
    .into_iter()
    .flatten()
    {
        let candidate = std::path::PathBuf::from(root)
            .join("Wasmer")
            .join("bin")
            .join(executable);
        if candidate.is_file() {
            return Ok(candidate);
        }
    }
    Err(
        "Wasmer was not found. Install Wasmer 7.x, add it to PATH, or set LOGITS_WASMER."
            .to_string(),
    )
}

fn create_run_directory() -> Result<std::path::PathBuf, String> {
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis();
    let path = std::env::temp_dir().join(format!(
        "logits-run-{}-{stamp}-{}",
        std::process::id(),
        RUN_ID.fetch_add(1, Ordering::Relaxed)
    ));
    fs::create_dir(&path)
        .map_err(|error| format!("Could not create a temporary run folder: {error}"))?;
    Ok(path)
}

const PYTHON_HARNESS: &str = r#"
import io, json, os, sys, traceback

with open(sys.argv[1], encoding="utf-8") as request_file:
    request = json.load(request_file)
source = compile(request["code"], "<learner>", "exec")
results = []
for test_input in request["inputs"]:
    output = io.StringIO()
    errors = io.StringIO()
    namespace = {"__name__": "__main__", "__file__": "<learner>"}
    old_stdin, old_stdout, old_stderr = sys.stdin, sys.stdout, sys.stderr
    old_cwd = os.getcwd()
    modules_before = set(sys.modules)
    exit_code = 0
    try:
        sys.stdin = io.StringIO(test_input)
        sys.stdout = output
        sys.stderr = errors
        exec(source, namespace, namespace)
    except SystemExit as exc:
        exit_code = exc.code if isinstance(exc.code, int) else (0 if exc.code is None else 1)
    except BaseException:
        exit_code = 1
        traceback.print_exc(file=errors)
    finally:
        sys.stdin, sys.stdout, sys.stderr = old_stdin, old_stdout, old_stderr
        os.chdir(old_cwd)
        for module_name in set(sys.modules) - modules_before:
            del sys.modules[module_name]
    results.append({"stdout": output.getvalue(), "stderr": errors.getvalue(), "exit_code": exit_code})
print(json.dumps(results, ensure_ascii=False))
"#;
