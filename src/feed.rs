use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::{Arc, Mutex};
use std::time::{SystemTime, UNIX_EPOCH};

pub const DEFAULT_FEED_URL: &str =
    "https://raw.githubusercontent.com/Nissmo89/Logits/main/content/manifest.json";
pub const SUPPORTED_SCHEMA_VERSION: u32 = 1;
const MAX_MANIFEST_BYTES: usize = 2 * 1024 * 1024;
const MAX_PROBLEM_BYTES: usize = 1024 * 1024;
const HTTP_TIMEOUT_SECS: u64 = 10;
const MANIFEST_FILENAME: &str = "manifest.json";
const SYNC_STATE_FILENAME: &str = "sync-state.json";

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct ContentManifest {
    pub schema_version: u32,
    pub version: u64,
    #[serde(default)]
    pub generated_at: Option<String>,
    #[serde(default)]
    pub problems: Vec<ManifestProblem>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct ManifestProblem {
    pub id: String,
    #[serde(default)]
    pub title: Option<String>,
    pub sha256: String,
    pub path: String,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct SyncState {
    pub local_version: Option<u64>,
    pub last_checked_at: Option<u64>,
    pub last_error: Option<String>,
    pub last_updated_count: usize,
}

#[derive(Clone, Debug, Serialize)]
pub struct FeedStatus {
    pub feed_url: String,
    pub local_version: Option<u64>,
    pub last_checked_at: Option<u64>,
    pub last_error: Option<String>,
    pub last_updated_count: usize,
    pub cached_problem_count: usize,
}

#[derive(Clone, Debug, Serialize)]
pub struct SyncResult {
    pub ok: bool,
    pub feed_url: String,
    pub remote_version: Option<u64>,
    pub updated_count: usize,
    pub skipped_count: usize,
    pub failed_count: usize,
    pub updated_ids: Vec<String>,
    pub errors: Vec<String>,
    pub last_checked_at: u64,
}

#[derive(Clone)]
pub struct ContentFeed {
    bundled_root: PathBuf,
    overlay_root: Option<PathBuf>,
    feed_url: String,
    lock: Arc<Mutex<()>>,
}

impl ContentFeed {
    pub fn new(bundled_root: PathBuf, overlay_root: Option<PathBuf>, feed_url: String) -> Self {
        Self {
            bundled_root,
            overlay_root,
            feed_url,
            lock: Arc::new(Mutex::new(())),
        }
    }

    pub fn from_env(bundled_root: PathBuf, data_dir: Option<PathBuf>) -> Self {
        let feed_url = std::env::var("LOGITS_FEED_URL")
            .ok()
            .map(|value| value.trim().to_string())
            .filter(|value| !value.is_empty())
            .unwrap_or_else(|| DEFAULT_FEED_URL.to_string());
        let overlay_root = data_dir.map(|dir| dir.join("content"));
        Self::new(bundled_root, overlay_root, feed_url)
    }

    pub fn overlay_root(&self) -> Option<&Path> {
        self.overlay_root.as_deref()
    }

    pub fn status(&self) -> FeedStatus {
        let state = self.load_state();
        let cached_problem_count = self
            .overlay_root
            .as_deref()
            .map(count_problem_files)
            .unwrap_or(0);
        FeedStatus {
            feed_url: self.feed_url.clone(),
            local_version: state.local_version,
            last_checked_at: state.last_checked_at,
            last_error: state.last_error,
            last_updated_count: state.last_updated_count,
            cached_problem_count,
        }
    }

    pub fn sync_now(&self) -> SyncResult {
        let checked_at = current_epoch_secs();
        let Some(overlay_root) = self.overlay_root.as_deref() else {
            return SyncResult {
                ok: false,
                feed_url: self.feed_url.clone(),
                remote_version: None,
                updated_count: 0,
                skipped_count: 0,
                failed_count: 0,
                updated_ids: Vec::new(),
                errors: vec!["Local content cache directory is unavailable.".to_string()],
                last_checked_at: checked_at,
            };
        };

        let Ok(_guard) = self.lock.lock() else {
            return SyncResult {
                ok: false,
                feed_url: self.feed_url.clone(),
                remote_version: None,
                updated_count: 0,
                skipped_count: 0,
                failed_count: 0,
                updated_ids: Vec::new(),
                errors: vec!["Content sync lock poisoned.".to_string()],
                last_checked_at: checked_at,
            };
        };

        let mut state = self.load_state_unlocked(overlay_root);
        state.last_checked_at = Some(checked_at);

        if !is_allowed_feed_url(&self.feed_url) {
            let err = format!(
                "Feed URL must use https:// (or localhost http:// for testing): {}",
                self.feed_url
            );
            state.last_error = Some(err.clone());
            let _ = save_state_unlocked(overlay_root, &state);
            return SyncResult {
                ok: false,
                feed_url: self.feed_url.clone(),
                remote_version: None,
                updated_count: 0,
                skipped_count: 0,
                failed_count: 0,
                updated_ids: Vec::new(),
                errors: vec![err],
                last_checked_at: checked_at,
            };
        }

        let manifest_bytes = match fetch_bytes(&self.feed_url, MAX_MANIFEST_BYTES) {
            Ok(bytes) => bytes,
            Err(error) => {
                state.last_error = Some(error.clone());
                let _ = save_state_unlocked(overlay_root, &state);
                return SyncResult {
                    ok: false,
                    feed_url: self.feed_url.clone(),
                    remote_version: None,
                    updated_count: 0,
                    skipped_count: 0,
                    failed_count: 0,
                    updated_ids: Vec::new(),
                    errors: vec![error],
                    last_checked_at: checked_at,
                };
            }
        };

        let manifest: ContentManifest = match serde_json::from_slice(&manifest_bytes) {
            Ok(manifest) => manifest,
            Err(error) => {
                let err = format!("Could not parse content manifest: {error}");
                state.last_error = Some(err.clone());
                let _ = save_state_unlocked(overlay_root, &state);
                return SyncResult {
                    ok: false,
                    feed_url: self.feed_url.clone(),
                    remote_version: None,
                    updated_count: 0,
                    skipped_count: 0,
                    failed_count: 0,
                    updated_ids: Vec::new(),
                    errors: vec![err],
                    last_checked_at: checked_at,
                };
            }
        };

        if manifest.schema_version != SUPPORTED_SCHEMA_VERSION {
            let err = format!(
                "Unsupported content feed schema v{} (app supports v{}).",
                manifest.schema_version, SUPPORTED_SCHEMA_VERSION
            );
            state.last_error = Some(err.clone());
            let _ = save_state_unlocked(overlay_root, &state);
            return SyncResult {
                ok: false,
                feed_url: self.feed_url.clone(),
                remote_version: Some(manifest.version),
                updated_count: 0,
                skipped_count: 0,
                failed_count: 0,
                updated_ids: Vec::new(),
                errors: vec![err],
                last_checked_at: checked_at,
            };
        }

        let Some(base_url) = manifest_base_url(&self.feed_url) else {
            let err = format!("Invalid feed URL: {}", self.feed_url);
            state.last_error = Some(err.clone());
            let _ = save_state_unlocked(overlay_root, &state);
            return SyncResult {
                ok: false,
                feed_url: self.feed_url.clone(),
                remote_version: Some(manifest.version),
                updated_count: 0,
                skipped_count: 0,
                failed_count: 0,
                updated_ids: Vec::new(),
                errors: vec![err],
                last_checked_at: checked_at,
            };
        };

        let mut updated_ids = Vec::new();
        let mut errors = Vec::new();
        let mut skipped_count = 0usize;
        let mut seen_ids = BTreeSet::new();

        for entry in &manifest.problems {
            if !is_safe_id(&entry.id) {
                errors.push(format!("Skipped invalid problem id: {}", entry.id));
                continue;
            }
            if !seen_ids.insert(entry.id.clone()) {
                errors.push(format!("Duplicate problem id in manifest: {}", entry.id));
                continue;
            }
            if !is_valid_sha256_hex(&entry.sha256) {
                errors.push(format!("Invalid sha256 for problem '{}'.", entry.id));
                continue;
            }
            if !is_safe_relative_problem_path(&entry.path) {
                errors.push(format!(
                    "Skipped unsafe path '{}' for problem '{}'.",
                    entry.path, entry.id
                ));
                continue;
            }

            let expected_hash = entry.sha256.to_ascii_lowercase();
            let overlay_file = overlay_root
                .join("problems")
                .join(&entry.id)
                .join("problem.json");

            // Check existing overlay first; if overlay exists, it overrides bundled.
            if overlay_file.is_file() {
                if file_sha256_hex(&overlay_file).as_deref() == Some(expected_hash.as_str()) {
                    skipped_count += 1;
                    continue;
                }
            } else if let Some(bundled_file) = existing_problem_file(&self.bundled_root, &entry.id)
            {
                if file_sha256_hex(&bundled_file).as_deref() == Some(expected_hash.as_str()) {
                    skipped_count += 1;
                    continue;
                }
            }

            let problem_url = format!("{base_url}/{}", entry.path);
            let bytes = match fetch_bytes(&problem_url, MAX_PROBLEM_BYTES) {
                Ok(bytes) => bytes,
                Err(error) => {
                    errors.push(format!("Failed to download '{}': {error}", entry.id));
                    continue;
                }
            };

            let actual_hash = sha256_hex(&bytes);
            if actual_hash != expected_hash {
                errors.push(format!(
                    "Checksum mismatch for '{}' (expected {}, got {}).",
                    entry.id, expected_hash, actual_hash
                ));
                continue;
            }

            if let Err(error) = validate_problem_json(&bytes, &entry.id) {
                errors.push(format!("Invalid problem JSON for '{}': {error}", entry.id));
                continue;
            }

            if let Err(error) = write_atomic(&overlay_file, &bytes) {
                errors.push(format!("Could not save '{}': {error}", entry.id));
                continue;
            }

            updated_ids.push(entry.id.clone());
        }

        let failed_count = errors.len();
        let updated_count = updated_ids.len();
        if failed_count == 0 {
            let _ = write_atomic(&overlay_root.join(MANIFEST_FILENAME), &manifest_bytes);
            state.local_version = Some(manifest.version);
            state.last_error = None;
        } else {
            state.last_error = Some(errors.join("; "));
        }
        state.last_updated_count = updated_count;
        let _ = save_state_unlocked(overlay_root, &state);

        SyncResult {
            ok: failed_count == 0,
            feed_url: self.feed_url.clone(),
            remote_version: Some(manifest.version),
            updated_count,
            skipped_count,
            failed_count,
            updated_ids,
            errors,
            last_checked_at: checked_at,
        }
    }

    fn load_state(&self) -> SyncState {
        let Some(overlay_root) = self.overlay_root.as_deref() else {
            return SyncState::default();
        };
        self.load_state_unlocked(overlay_root)
    }

    fn load_state_unlocked(&self, overlay_root: &Path) -> SyncState {
        let path = overlay_root.join(SYNC_STATE_FILENAME);
        let Ok(raw) = fs::read_to_string(&path) else {
            return SyncState::default();
        };
        serde_json::from_str(&raw).unwrap_or_default()
    }
}

pub fn load_problem_merged(
    bundled_root: &Path,
    overlay_root: Option<&Path>,
    id: &str,
) -> Result<serde_json::Value, String> {
    if let Some(overlay) = overlay_root {
        if let Some(path) = existing_problem_file(overlay, id) {
            if let Ok(problem) = read_problem_file(&path, id) {
                let mut problem = problem;
                if !problem.get("category").is_some_and(is_known_category) {
                    let bundled_path = existing_problem_file(bundled_root, id);
                    if let Some(bundled_path) = bundled_path {
                        if let Ok(bundled_problem) = read_problem_file(&bundled_path, id) {
                            if bundled_problem.get("category").is_some_and(is_known_category) {
                                problem["category"] = bundled_problem["category"].clone();
                            }
                        }
                    }
                }
                return Ok(problem);
            }
        }
    }
    let path = existing_problem_file(bundled_root, id)
        .unwrap_or_else(|| bundled_root.join("problems").join(id).join("problem.json"));
    read_problem_file(&path, id)
}

pub fn load_problem_list_merged(
    bundled_root: &Path,
    overlay_root: Option<&Path>,
) -> Result<Vec<serde_json::Value>, String> {
    let mut by_id: BTreeMap<String, serde_json::Value> = BTreeMap::new();
    collect_problem_summaries(bundled_root, &mut by_id)?;
    if let Some(overlay) = overlay_root {
        if overlay.join("problems").is_dir() {
            collect_problem_summaries(overlay, &mut by_id)?;
        }
    }
    let mut results: Vec<serde_json::Value> = by_id.into_values().collect();
    results.sort_by(|a, b| a["title"].as_str().cmp(&b["title"].as_str()));
    Ok(results)
}

fn collect_problem_summaries(
    content_root: &Path,
    by_id: &mut BTreeMap<String, serde_json::Value>,
) -> Result<(), String> {
    let entries = fs::read_dir(content_root.join("problems"))
        .map_err(|error| format!("Could not read the problem folder: {error}"))?;
    for entry in entries.flatten() {
        let path = entry.path();
        let problem_file = if path.is_dir() {
            let candidate = path.join("problem.json");
            candidate.is_file().then_some(candidate)
        } else if path
            .extension()
            .is_some_and(|extension| extension == "json")
        {
            Some(path)
        } else {
            None
        };

        let Some(problem_file) = problem_file else {
            continue;
        };
        let Ok(data) = fs::read_to_string(problem_file) else {
            continue;
        };
        let Ok(problem) = serde_json::from_str::<serde_json::Value>(&data) else {
            continue;
        };
        let Some(id) = problem["id"].as_str() else {
            continue;
        };
        let level = problem
            .get("level")
            .cloned()
            .or_else(|| problem.get("difficulty").cloned())
            .unwrap_or(serde_json::Value::Null);
        let mut summary = serde_json::json!({
            "id": id,
            "title": problem["title"],
            "level": level,
            "category": problem["category"],
            "tags": problem["tags"]
        });
        if !is_known_category(&summary["category"]) {
            if let Some(category) = by_id
                .get(id)
                .and_then(|existing| existing.get("category"))
                .filter(|category| is_known_category(category))
            {
                summary["category"] = category.clone();
            }
        }
        if summary["tags"].is_null() {
            if let Some(tags) = by_id
                .get(id)
                .and_then(|existing| existing.get("tags"))
                .filter(|tags| !tags.is_null())
            {
                summary["tags"] = tags.clone();
            }
        }
        by_id.insert(id.to_string(), summary);
    }
    Ok(())
}

fn is_known_category(value: &serde_json::Value) -> bool {
    matches!(
        value.as_str(),
        Some(
            "LOGIC"
                | "MATH"
                | "BITS"
                | "STRINGS"
                | "ARRAYS"
                | "PATTERNS"
                | "ALGORITHMS"
                | "STRUCTURES"
                | "GRIDS"
        )
    )
}

fn existing_problem_file(content_root: &Path, id: &str) -> Option<PathBuf> {
    let folder_path = content_root.join("problems").join(id).join("problem.json");
    if folder_path.is_file() {
        return Some(folder_path);
    }
    let flat_path = content_root.join("problems").join(format!("{id}.json"));
    flat_path.is_file().then_some(flat_path)
}

fn read_problem_file(path: &Path, id: &str) -> Result<serde_json::Value, String> {
    let data = fs::read_to_string(path).map_err(|_| format!("Problem '{id}' was not found."))?;
    serde_json::from_str(&data).map_err(|error| format!("Could not read problem '{id}': {error}"))
}

fn count_problem_files(overlay_root: &Path) -> usize {
    let mut map = BTreeMap::new();
    if overlay_root.join("problems").is_dir() {
        let _ = collect_problem_summaries(overlay_root, &mut map);
    }
    map.len()
}

fn save_state_unlocked(overlay_root: &Path, state: &SyncState) -> Result<(), String> {
    let bytes = serde_json::to_vec_pretty(state)
        .map_err(|error| format!("Could not encode sync state: {error}"))?;
    write_atomic(&overlay_root.join(SYNC_STATE_FILENAME), &bytes)
}

fn locate_curl() -> &'static str {
    if cfg!(windows) {
        "curl.exe"
    } else {
        "curl"
    }
}

fn fetch_bytes(url: &str, max_bytes: usize) -> Result<Vec<u8>, String> {
    if !is_allowed_feed_url(url) {
        return Err(format!("Blocked disallowed URL scheme: {url}"));
    }
    let proto = if url.starts_with("https://") {
        "=https"
    } else {
        "=http"
    };
    let output = Command::new(locate_curl())
        .args([
            "--silent",
            "--show-error",
            "--fail",
            "--location",
            "--max-time",
            &HTTP_TIMEOUT_SECS.to_string(),
            "--max-filesize",
            &max_bytes.to_string(),
            "--proto",
            proto,
            "--proto-redir",
            "=https",
            "-H",
            "Accept: application/json",
            "--user-agent",
            "logits-local-app",
            "--",
            url,
        ])
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .output()
        .map_err(|error| format!("Could not run curl to fetch updates: {error}"))?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
        return Err(if stderr.is_empty() {
            format!("Download failed ({}).", output.status)
        } else {
            stderr
        });
    }
    if output.stdout.len() > max_bytes {
        return Err(format!("Response exceeded {max_bytes} byte limit."));
    }
    Ok(output.stdout)
}

fn validate_problem_json(bytes: &[u8], expected_id: &str) -> Result<(), String> {
    let value: serde_json::Value =
        serde_json::from_slice(bytes).map_err(|error| error.to_string())?;
    let object = value
        .as_object()
        .ok_or_else(|| "Expected a JSON object.".to_string())?;
    let actual_id = object
        .get("id")
        .and_then(|v| v.as_str())
        .ok_or_else(|| "Missing problem id.".to_string())?;
    if actual_id != expected_id {
        return Err(format!(
            "Problem id mismatch (expected '{expected_id}', got '{actual_id}')."
        ));
    }
    if let Some(schema_value) = object.get("schema_version") {
        let schema = schema_value
            .as_u64()
            .ok_or_else(|| "schema_version must be an integer.".to_string())?;
        if schema != SUPPORTED_SCHEMA_VERSION as u64 {
            return Err(format!(
                "Unsupported problem schema_version {schema} (app supports v{}).",
                SUPPORTED_SCHEMA_VERSION
            ));
        }
    }
    Ok(())
}

fn manifest_base_url(feed_url: &str) -> Option<&str> {
    let (base, _) = feed_url.rsplit_once('/')?;
    (!base.is_empty()).then_some(base)
}

fn is_allowed_feed_url(url: &str) -> bool {
    url.starts_with("https://")
        || url.starts_with("http://127.0.0.1:")
        || url.starts_with("http://127.0.0.1/")
        || url.starts_with("http://localhost:")
        || url.starts_with("http://localhost/")
        || url.starts_with("http://[::1]:")
}

fn is_safe_relative_problem_path(path: &str) -> bool {
    path.starts_with("problems/")
        && path.ends_with(".json")
        && !path.contains('\\')
        && !path.contains(':')
        && !path.contains('?')
        && !path.contains('#')
        && path
            .split('/')
            .all(|part| !part.is_empty() && part != "." && part != "..")
}

fn is_safe_id(id: &str) -> bool {
    !id.is_empty()
        && id
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
}

fn is_valid_sha256_hex(value: &str) -> bool {
    value.len() == 64 && value.bytes().all(|b| b.is_ascii_hexdigit())
}

// Standard FIPS 180-4 SHA-256 so content verification needs zero external crates.
fn sha256_hex(bytes: &[u8]) -> String {
    const K: [u32; 64] = [
        0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4,
        0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe,
        0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f,
        0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7,
        0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc,
        0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b,
        0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116,
        0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
        0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7,
        0xc67178f2,
    ];
    let mut h: [u32; 8] = [
        0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab,
        0x5be0cd19,
    ];

    let bit_len = (bytes.len() as u64).wrapping_mul(8);
    let mut padded = bytes.to_vec();
    padded.push(0x80);
    while (padded.len() % 64) != 56 {
        padded.push(0);
    }
    padded.extend_from_slice(&bit_len.to_be_bytes());

    let mut w = [0u32; 64];
    for chunk in padded.chunks_exact(64) {
        for (i, word) in chunk.chunks_exact(4).enumerate() {
            w[i] = u32::from_be_bytes([word[0], word[1], word[2], word[3]]);
        }
        for i in 16..64 {
            let s0 = w[i - 15].rotate_right(7) ^ w[i - 15].rotate_right(18) ^ (w[i - 15] >> 3);
            let s1 = w[i - 2].rotate_right(17) ^ w[i - 2].rotate_right(19) ^ (w[i - 2] >> 10);
            w[i] = w[i - 16]
                .wrapping_add(s0)
                .wrapping_add(w[i - 7])
                .wrapping_add(s1);
        }

        let [mut a, mut b, mut c, mut d, mut e, mut f, mut g, mut hh] = h;
        for i in 0..64 {
            let s1 = e.rotate_right(6) ^ e.rotate_right(11) ^ e.rotate_right(25);
            let ch = (e & f) ^ ((!e) & g);
            let temp1 = hh
                .wrapping_add(s1)
                .wrapping_add(ch)
                .wrapping_add(K[i])
                .wrapping_add(w[i]);
            let s0 = a.rotate_right(2) ^ a.rotate_right(13) ^ a.rotate_right(22);
            let maj = (a & b) ^ (a & c) ^ (b & c);
            let temp2 = s0.wrapping_add(maj);

            hh = g;
            g = f;
            f = e;
            e = d.wrapping_add(temp1);
            d = c;
            c = b;
            b = a;
            a = temp1.wrapping_add(temp2);
        }

        h[0] = h[0].wrapping_add(a);
        h[1] = h[1].wrapping_add(b);
        h[2] = h[2].wrapping_add(c);
        h[3] = h[3].wrapping_add(d);
        h[4] = h[4].wrapping_add(e);
        h[5] = h[5].wrapping_add(f);
        h[6] = h[6].wrapping_add(g);
        h[7] = h[7].wrapping_add(hh);
    }

    let mut hex = String::with_capacity(64);
    for word in h {
        use std::fmt::Write;
        let _ = write!(&mut hex, "{word:08x}");
    }
    hex
}

fn file_sha256_hex(path: &Path) -> Option<String> {
    let bytes = fs::read(path).ok()?;
    Some(sha256_hex(&bytes))
}

fn current_epoch_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs()
}

fn write_atomic(target: &Path, bytes: &[u8]) -> Result<(), String> {
    let parent = target
        .parent()
        .ok_or_else(|| format!("Invalid target path: {}", target.display()))?;
    fs::create_dir_all(parent)
        .map_err(|error| format!("Could not create directory {}: {error}", parent.display()))?;
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_nanos();
    let filename = target
        .file_name()
        .and_then(|name| name.to_str())
        .unwrap_or("data");
    let temp = parent.join(format!(".{filename}.{}-{stamp}.tmp", std::process::id()));
    if let Err(error) = fs::write(&temp, bytes) {
        let _ = fs::remove_file(&temp);
        return Err(format!("Could not write temporary file: {error}"));
    }
    if let Err(error) = atomic_replace(&temp, target) {
        let _ = fs::remove_file(&temp);
        return Err(format!(
            "Could not save {} atomically: {error}",
            target.display()
        ));
    }
    Ok(())
}

#[cfg(not(windows))]
fn atomic_replace(from: &Path, to: &Path) -> std::io::Result<()> {
    fs::rename(from, to)
}

#[cfg(windows)]
fn atomic_replace(from: &Path, to: &Path) -> std::io::Result<()> {
    use std::iter::once;
    use std::os::windows::ffi::OsStrExt;

    let from: Vec<u16> = from.as_os_str().encode_wide().chain(once(0)).collect();
    let to: Vec<u16> = to.as_os_str().encode_wide().chain(once(0)).collect();
    // MOVEFILE_REPLACE_EXISTING | MOVEFILE_WRITE_THROUGH.
    let flags = 0x0000_0001 | 0x0000_0008;
    let replaced = unsafe { MoveFileExW(from.as_ptr(), to.as_ptr(), flags) };
    if replaced == 0 {
        Err(std::io::Error::last_os_error())
    } else {
        Ok(())
    }
}

#[cfg(windows)]
#[link(name = "kernel32")]
unsafe extern "system" {
    fn MoveFileExW(existing: *const u16, replacement: *const u16, flags: u32) -> i32;
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::thread;
    use tiny_http::{Response, Server, StatusCode};

    fn temp_dir(name: &str) -> PathBuf {
        let stamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default()
            .as_nanos();
        std::env::temp_dir().join(format!(
            "logits-feed-test-{name}-{}-{stamp}",
            std::process::id()
        ))
    }

    #[test]
    fn sha256_matches_known_vector() {
        assert_eq!(
            sha256_hex(b""),
            "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
        );
        assert_eq!(
            sha256_hex(b"hello"),
            "2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824"
        );
        assert_eq!(
            sha256_hex(b"abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq"),
            "248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1"
        );
    }

    #[test]
    fn url_and_path_validation() {
        assert!(is_allowed_feed_url("https://example.com/manifest.json"));
        assert!(is_allowed_feed_url("http://127.0.0.1:9999/manifest.json"));
        assert!(!is_allowed_feed_url("http://example.com/manifest.json"));

        assert!(is_safe_relative_problem_path("problems/foo/problem.json"));
        assert!(is_safe_relative_problem_path("problems/foo.json"));
        assert!(!is_safe_relative_problem_path("problems/../secret.json"));
        assert!(!is_safe_relative_problem_path("other/foo.json"));
        assert!(!is_safe_relative_problem_path("problems\\foo.json"));
        assert!(!is_safe_relative_problem_path("https://evil.com/p.json"));
    }

    #[test]
    fn overlay_problem_overrides_bundled_problem() {
        let bundled = temp_dir("bundled");
        let overlay = temp_dir("overlay");
        let b_dir = bundled.join("problems").join("alpha");
        let o_dir = overlay.join("problems").join("alpha");
        fs::create_dir_all(&b_dir).unwrap();
        fs::create_dir_all(&o_dir).unwrap();
        fs::write(
            b_dir.join("problem.json"),
            r#"{"id":"alpha","title":"Old Title","difficulty":"Starter","category":"MATH"}"#,
        )
        .unwrap();
        fs::write(
            o_dir.join("problem.json"),
            r#"{"id":"alpha","title":"New Title","difficulty":"Easy","category":"SoloLearn Code Coach"}"#,
        )
        .unwrap();

        let list = load_problem_list_merged(&bundled, Some(&overlay)).unwrap();
        assert_eq!(list.len(), 1);
        assert_eq!(list[0]["title"], "New Title");
        assert_eq!(list[0]["level"], "Easy");
        assert_eq!(list[0]["category"], "MATH");

        let single = load_problem_merged(&bundled, Some(&overlay), "alpha").unwrap();
        assert_eq!(single["title"], "New Title");
        assert_eq!(single["category"], "MATH");

        let _ = fs::remove_dir_all(&bundled);
        let _ = fs::remove_dir_all(&overlay);
    }

    #[test]
    fn atomic_write_replaces_existing_file() {
        let directory = temp_dir("atomic-write");
        let target = directory.join("nested").join("value.json");
        write_atomic(&target, br#"{"version":1}"#).unwrap();
        write_atomic(&target, br#"{"version":2}"#).unwrap();
        assert_eq!(fs::read(&target).unwrap(), br#"{"version":2}"#);
        let _ = fs::remove_dir_all(&directory);
    }

    #[test]
    fn sync_downloads_verifies_skips_and_rejects_tampered() {
        let good_body =
            br#"{"id":"new-prob","title":"New Prob","difficulty":"Starter","test_cases":[]}"#;
        let good_hash = sha256_hex(good_body);
        let bad_body = br#"{"id":"tampered","title":"Tampered","difficulty":"Starter"}"#;
        let fake_hash = "0".repeat(64);
        let manifest = serde_json::json!({
            "schema_version": 1,
            "version": 2,
            "problems": [
                {
                    "id": "new-prob",
                    "title": "New Prob",
                    "sha256": good_hash,
                    "path": "problems/new-prob/problem.json"
                },
                {
                    "id": "tampered",
                    "title": "Tampered",
                    "sha256": fake_hash,
                    "path": "problems/tampered/problem.json"
                }
            ]
        })
        .to_string();

        let server = Server::http("127.0.0.1:0").expect("start test server");
        let addr = server.server_addr().to_ip().unwrap();
        let feed_url = format!("http://{addr}/manifest.json");
        let good_bytes = good_body.to_vec();
        let bad_bytes = bad_body.to_vec();
        let handle = thread::spawn(move || {
            for request in server.incoming_requests().take(5) {
                let url = request.url().to_string();
                let resp = if url == "/manifest.json" {
                    Response::from_string(manifest.clone())
                } else if url == "/problems/new-prob/problem.json" {
                    Response::from_data(good_bytes.clone())
                } else if url == "/problems/tampered/problem.json" {
                    Response::from_data(bad_bytes.clone())
                } else {
                    Response::from_string("not found").with_status_code(StatusCode(404))
                };
                let _ = request.respond(resp);
            }
        });

        let bundled = temp_dir("sync-bundled");
        let data_dir = temp_dir("sync-data");
        fs::create_dir_all(bundled.join("problems")).unwrap();
        let feed = ContentFeed::new(bundled.clone(), Some(data_dir.join("content")), feed_url);

        let first = feed.sync_now();
        assert!(!first.ok);
        assert_eq!(first.updated_count, 1);
        assert_eq!(first.failed_count, 1);
        assert_eq!(first.updated_ids, vec!["new-prob".to_string()]);
        assert!(data_dir
            .join("content/problems/new-prob/problem.json")
            .is_file());
        assert!(!data_dir
            .join("content/problems/tampered/problem.json")
            .exists());

        let second = feed.sync_now();
        assert_eq!(second.updated_count, 0);
        assert_eq!(second.skipped_count, 1);
        assert_eq!(second.failed_count, 1);

        let _ = handle.join();
        let _ = fs::remove_dir_all(&bundled);
        let _ = fs::remove_dir_all(&data_dir);
    }
}
