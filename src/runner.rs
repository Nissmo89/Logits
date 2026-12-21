use serde::{Deserialize, Serialize};
use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

const PYTHON_PACKAGE: &str = "python/python@=3.13.18";
const PYTHON_WEBC_FILENAME: &str = "python-3.13.18.webc";
const MAX_OUTPUT_BYTES: usize = 1024 * 1024;
const PER_CASE_LIMIT: Duration = Duration::from_secs(15);
const STALE_TEMP_AGE: Duration = Duration::from_secs(60 * 60);
static RUNTIME_READY: Mutex<Option<PathBuf>> = Mutex::new(None);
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
    ensure_python_webc().map(|_| ())
}

fn ensure_python_webc() -> Result<PathBuf, String> {
    let mut guard = RUNTIME_READY
        .lock()
        .map_err(|_| "Runtime initialization lock poisoned.".to_string())?;
    if let Some(path) = guard.as_ref() {
        if path.is_file() {
            return Ok(path.clone());
        }
        *guard = None;
    }
    let path = prepare_runtime_once()?;
    *guard = Some(path.clone());
    Ok(path)
}

fn prepare_runtime_once() -> Result<PathBuf, String> {
    let wasmer = locate_wasmer()?;
    let python_webc = locate_or_download_python_webc(&wasmer)?;

    // Verify the local .webc runs offline and warm Wasmer's compiled module cache.
    let mut command = build_smoke_command(&wasmer, &python_webc);
    command
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::piped());
    let output = command.output().map_err(|error| {
        format!(
            "Could not start the local Python runtime at {}: {error}.",
            python_webc.display()
        )
    })?;
    if output.status.success() {
        Ok(python_webc)
    } else {
        Err(format!(
            "Local Python runtime check failed ({}) for {}: {}. Check Wasmer directly with `wasmer run --offline \"{}\" -- -c \"print(1 + 1)\"`.",
            output.status,
            python_webc.display(),
            String::from_utf8_lossy(&output.stderr).trim(),
            python_webc.display()
        ))
    }
}

fn locate_or_download_python_webc(wasmer: &Path) -> Result<PathBuf, String> {
    if let Some(path) = std::env::var_os("LOGITS_PYTHON_WEBC") {
        let path = PathBuf::from(path);
        if path.is_file() {
            return Ok(path);
        }
        return Err(format!(
            "LOGITS_PYTHON_WEBC does not point to a file: {}",
            path.display()
        ));
    }

    if let Ok(app) = std::env::current_exe() {
        if let Some(dir) = app.parent() {
            let bundled = dir.join("tools").join("wasmer").join(PYTHON_WEBC_FILENAME);
            if bundled.is_file() {
                return Ok(bundled);
            }
        }
    }

    let target = default_python_webc_path()?;
    if let Some(parent) = target.parent() {
        cleanup_stale_runtime_temp_files(parent, SystemTime::now());
    }
    if target.is_file() {
        return Ok(target);
    }

    download_python_webc(wasmer, &target)?;
    Ok(target)
}

fn cleanup_stale_runtime_temp_files(dir: &Path, now: SystemTime) {
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        let Some(name) = path.file_name().and_then(|value| value.to_str()) else {
            continue;
        };
        let is_temp = name.starts_with(".tmp") || name.ends_with(".part");
        if !is_temp {
            continue;
        }
        let Ok(metadata) = entry.metadata() else {
            continue;
        };
        let Ok(modified) = metadata.modified() else {
            continue;
        };
        if now.duration_since(modified).is_ok_and(|age| age >= STALE_TEMP_AGE) {
            let _ = fs::remove_file(&path);
        }
    }
}

fn default_python_webc_path() -> Result<PathBuf, String> {
    let base = default_data_dir()?;
    Ok(python_webc_path_in(&base))
}

fn python_webc_path_in(base: &Path) -> PathBuf {
    base.join("runtime").join(PYTHON_WEBC_FILENAME)
}

pub(crate) fn default_data_dir() -> Result<PathBuf, String> {
    #[cfg(windows)]
    {
        if let Some(dir) = std::env::var_os("LOCALAPPDATA") {
            return Ok(PathBuf::from(dir).join("Logits"));
        }
        if let Some(profile) = std::env::var_os("USERPROFILE") {
            return Ok(PathBuf::from(profile)
                .join("AppData")
                .join("Local")
                .join("Logits"));
        }
    }
    #[cfg(target_os = "macos")]
    {
        if let Some(home) = std::env::var_os("HOME") {
            return Ok(PathBuf::from(home)
                .join("Library")
                .join("Application Support")
                .join("Logits"));
        }
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        if let Some(dir) = std::env::var_os("XDG_DATA_HOME").filter(|value| !value.is_empty()) {
            return Ok(PathBuf::from(dir).join("logits"));
        }
        if let Some(home) = std::env::var_os("HOME") {
            return Ok(PathBuf::from(home)
                .join(".local")
                .join("share")
                .join("logits"));
        }
    }
    Err(
        "Could not determine a local data directory for Python. Set LOGITS_PYTHON_WEBC to a downloaded .webc file."
            .to_string(),
    )
}

fn download_python_webc(wasmer: &Path, target: &Path) -> Result<(), String> {
    let parent = target
        .parent()
        .ok_or_else(|| format!("Invalid local Python runtime path: {}", target.display()))?;
    fs::create_dir_all(parent).map_err(|error| {
        format!(
            "Could not create local Python runtime directory {}: {error}",
            parent.display()
        )
    })?;

    // Download into a sibling temp file so interrupted downloads never leave a corrupt .webc.
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis();
    let part_path = parent.join(format!(
        "{PYTHON_WEBC_FILENAME}.{}-{stamp}.part",
        std::process::id()
    ));

    let mut command = Command::new(wasmer);
    command
        .arg("package")
        .arg("download")
        .arg(PYTHON_PACKAGE)
        .arg("--validate")
        .arg("-o")
        .arg(&part_path)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::piped());

    let output = command.output().map_err(|error| {
        let _ = fs::remove_file(&part_path);
        format!(
            "Could not download the local Python runtime: {error}. Download it manually with `wasmer package download {PYTHON_PACKAGE} --validate -o \"{}\"`.",
            target.display()
        )
    })?;

    if !output.status.success() {
        let _ = fs::remove_file(&part_path);
        return Err(format!(
            "Python runtime download failed ({}): {}. Download it manually with `wasmer package download {PYTHON_PACKAGE} --validate -o \"{}\"`.",
            output.status,
            String::from_utf8_lossy(&output.stderr).trim(),
            target.display()
        ));
    }

    if let Err(error) = fs::rename(&part_path, target) {
        let _ = fs::remove_file(&part_path);
        if target.is_file() {
            return Ok(());
        }
        return Err(format!(
            "Could not save downloaded Python runtime to {}: {error}",
            target.display()
        ));
    }

    Ok(())
}

fn build_smoke_command(wasmer: &Path, python_webc: &Path) -> Command {
    let mut command = Command::new(wasmer);
    command
        .arg("run")
        .arg("--offline")
        .arg(python_webc)
        .args(["--", "-c", "pass"]);
    command
}

fn build_worker_command(wasmer: &Path, python_webc: &Path, workspace: &Path) -> Command {
    let mut command = Command::new(wasmer);
    command
        .arg("run")
        .arg("--offline")
        .arg("--volume")
        .arg(".:/workspace")
        .arg(python_webc)
        .args(["--", "/workspace/harness.py", "/workspace/request.json"])
        .current_dir(workspace);
    command
}

pub fn run_python_cases(code: &str, inputs: &[String]) -> Result<Vec<RunOutput>, String> {
    let python_webc = ensure_python_webc()?;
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

    let mut command = build_worker_command(&wasmer, &python_webc, workspace);
    let mut child = command
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|error| format!("Could not start the local Python worker: {error}"))?;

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

#[cfg(test)]
mod tests {
    use super::*;
    use std::ffi::OsStr;

    #[test]
    fn python_webc_path_uses_runtime_subdirectory() {
        let base = Path::new("logits-data");
        assert_eq!(
            python_webc_path_in(base),
            base.join("runtime").join(PYTHON_WEBC_FILENAME)
        );
    }

    #[test]
    fn runner_smoke_command_uses_offline_local_webc() {
        let webc = Path::new("local/python-3.13.18.webc");
        let command = build_smoke_command(Path::new("wasmer"), webc);
        let args: Vec<&OsStr> = command.get_args().collect();
        assert_eq!(
            args,
            vec![
                OsStr::new("run"),
                OsStr::new("--offline"),
                webc.as_os_str(),
                OsStr::new("--"),
                OsStr::new("-c"),
                OsStr::new("pass"),
            ]
        );
    }

    #[test]
    fn runner_worker_command_mounts_workspace_and_uses_offline_local_webc() {
        let webc = Path::new("local/python-3.13.18.webc");
        let workspace = Path::new("tmp-workspace");
        let command = build_worker_command(Path::new("wasmer"), webc, workspace);
        let args: Vec<&OsStr> = command.get_args().collect();
        assert_eq!(
            args,
            vec![
                OsStr::new("run"),
                OsStr::new("--offline"),
                OsStr::new("--volume"),
                OsStr::new(".:/workspace"),
                webc.as_os_str(),
                OsStr::new("--"),
                OsStr::new("/workspace/harness.py"),
                OsStr::new("/workspace/request.json"),
            ]
        );
        assert_eq!(command.get_current_dir(), Some(workspace));
    }

    #[test]
    fn cleanup_removes_only_stale_temp_files() {
        let stamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!(
            "logits-runtime-cleanup-test-{}-{stamp}",
            std::process::id()
        ));
        fs::create_dir_all(&dir).expect("create temp dir");
        let stale_tmp = dir.join(".tmpold123");
        let stale_part = dir.join("python.webc.part");
        let keep_webc = dir.join(PYTHON_WEBC_FILENAME);
        fs::write(&stale_tmp, b"old").unwrap();
        fs::write(&stale_part, b"old").unwrap();
        fs::write(&keep_webc, b"keep").unwrap();

        let future = SystemTime::now() + STALE_TEMP_AGE + Duration::from_secs(5);
        cleanup_stale_runtime_temp_files(&dir, future);
        assert!(!stale_tmp.exists());
        assert!(!stale_part.exists());
        assert!(keep_webc.exists());

        let fresh_tmp = dir.join(".tmpfresh");
        fs::write(&fresh_tmp, b"fresh").unwrap();
        cleanup_stale_runtime_temp_files(&dir, SystemTime::now());
        assert!(fresh_tmp.exists());

        let _ = fs::remove_dir_all(&dir);
    }
}
