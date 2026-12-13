use std::fs;
use std::io::{Read, Write};
use std::process::{Command, Stdio};
use std::sync::Arc;
use std::sync::OnceLock;
use std::sync::atomic::{AtomicBool, AtomicU64, AtomicUsize, Ordering};
use std::thread;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

const PYTHON_PACKAGE: &str = "python/python@=3.13.18";
const MAX_OUTPUT_BYTES: usize = 1024 * 1024;
const TIME_LIMIT: Duration = Duration::from_secs(15);
const FIRST_RUN_LIMIT: Duration = Duration::from_secs(120);
static FIRST_RUN: OnceLock<AtomicBool> = OnceLock::new();
static RUN_ID: AtomicU64 = AtomicU64::new(0);

struct TempRunDir(std::path::PathBuf);

impl Drop for TempRunDir {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

pub struct RunOutput {
    pub stdout: String,
    pub stderr: String,
    pub exit_code: i32,
}

pub fn run_python(code: &str, input: &str) -> Result<RunOutput, String> {
    let wasmer = locate_wasmer()?;
    let temp_dir = TempRunDir(create_run_directory()?);
    let temp_path = &temp_dir.0;
    let source = temp_path.join("solution.py");
    fs::write(&source, code).map_err(|error| format!("Could not save solution: {error}"))?;

    let mut child = Command::new(&wasmer)
        .args([
            "run",
            "--volume",
            ".:/workspace",
            PYTHON_PACKAGE,
            "--",
            "/workspace/solution.py",
        ])
        .current_dir(temp_path)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|error| {
            format!(
                "Could not start Wasmer ({:?}): {error}. Install Wasmer, then run `wasmer run python/python@=3.13.18 -- -c \"print(1 + 1)\"` once to fetch the Python WASI runtime.",
                wasmer
            )
        })?;

    if let Some(mut stdin) = child.stdin.take() {
        stdin
            .write_all(input.as_bytes())
            .map_err(|error| format!("Could not send test input: {error}"))?;
    }
    let stdout = child.stdout.take().expect("stdout was piped");
    let stderr = child.stderr.take().expect("stderr was piped");
    let too_much_output = Arc::new(AtomicBool::new(false));
    let total_output = Arc::new(AtomicUsize::new(0));
    let stdout_flag = too_much_output.clone();
    let stderr_flag = too_much_output.clone();
    let stdout_total = total_output.clone();
    let stderr_total = total_output.clone();
    let stdout_reader = thread::spawn(move || read_bounded(stdout, stdout_total, stdout_flag));
    let stderr_reader = thread::spawn(move || read_bounded(stderr, stderr_total, stderr_flag));

    let is_first_run = !FIRST_RUN
        .get_or_init(|| AtomicBool::new(false))
        .swap(true, Ordering::Relaxed);
    let time_limit = if is_first_run {
        FIRST_RUN_LIMIT
    } else {
        TIME_LIMIT
    };
    let started = Instant::now();
    let exit_status = loop {
        if too_much_output.load(Ordering::Relaxed) {
            let _ = child.kill();
            let _ = child.wait();
            return Err("Program stopped: output exceeded the 1 MB limit.".to_string());
        }
        if started.elapsed() >= time_limit {
            let _ = child.kill();
            let _ = child.wait();
            return Err(
                "Time limit exceeded (15 seconds). Check for an infinite loop.".to_string(),
            );
        }
        match child.try_wait() {
            Ok(Some(status)) => break status,
            Ok(None) => thread::sleep(Duration::from_millis(20)),
            Err(error) => {
                let _ = child.kill();
                let _ = child.wait();
                return Err(format!("Could not wait for Wasmer: {error}"));
            }
        }
    };

    let out = stdout_reader
        .join()
        .map_err(|_| "Could not read program output.")?;
    let err = stderr_reader
        .join()
        .map_err(|_| "Could not read program errors.")?;
    Ok(RunOutput {
        stdout: String::from_utf8_lossy(&out).to_string(),
        stderr: String::from_utf8_lossy(&err).to_string(),
        exit_code: exit_status.code().unwrap_or(-1),
    })
}

fn read_bounded(
    mut reader: impl Read,
    total_output: Arc<AtomicUsize>,
    overflow: Arc<AtomicBool>,
) -> Vec<u8> {
    let mut collected = Vec::new();
    let mut chunk = [0u8; 8192];
    loop {
        match reader.read(&mut chunk) {
            Ok(0) | Err(_) => break,
            Ok(count) => {
                let previously_collected = total_output.fetch_add(count, Ordering::Relaxed);
                let remaining = MAX_OUTPUT_BYTES.saturating_sub(previously_collected);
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
    if let Ok(app_executable) = std::env::current_exe() {
        if let Some(app_dir) = app_executable.parent() {
            let bundled = app_dir
                .join("tools")
                .join("wasmer")
                .join("bin")
                .join(executable);
            if bundled.is_file() {
                return Ok(bundled);
            }
        }
    }
    if let Ok(root) = std::env::var("CARGO_MANIFEST_DIR") {
        let bundled = std::path::Path::new(&root)
            .join("tools")
            .join("wasmer")
            .join("bin")
            .join(executable);
        if bundled.is_file() {
            return Ok(bundled);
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

    Err("Wasmer was not found. Install Wasmer 7.x, add it to PATH, or set LOGITS_WASMER to its executable.".to_string())
}

fn create_run_directory() -> Result<std::path::PathBuf, String> {
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis();
    let mut path = std::env::temp_dir();
    path.push(format!(
        "logits-run-{}-{stamp}-{}",
        std::process::id(),
        RUN_ID.fetch_add(1, Ordering::Relaxed)
    ));
    fs::create_dir(&path)
        .map_err(|error| format!("Could not create a temporary run folder: {error}"))?;
    Ok(path)
}
