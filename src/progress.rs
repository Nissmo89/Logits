use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::{SystemTime, UNIX_EPOCH};

const PROGRESS_FILENAME: &str = "progress.json";
const SOLUTIONS_DIRNAME: &str = "solutions";
pub const SCHEMA_VERSION: u32 = 1;

#[derive(Clone, Debug, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(default)]
pub struct ProgressData {
    pub schema_version: u32,
    pub solved: BTreeSet<String>,
    pub solved_at: BTreeMap<String, u64>,
    pub explored: BTreeSet<String>,
}

impl ProgressData {
    pub fn new() -> Self {
        Self {
            schema_version: SCHEMA_VERSION,
            solved: BTreeSet::new(),
            solved_at: BTreeMap::new(),
            explored: BTreeSet::new(),
        }
    }

    pub fn merge_patch(&mut self, patch: &ProgressPatch, now_epoch_secs: u64) -> bool {
        let mut changed = false;
        if self.schema_version == 0 {
            self.schema_version = SCHEMA_VERSION;
            changed = true;
        }
        for id in &patch.solved {
            if !is_safe_id(id) {
                continue;
            }
            if self.solved.insert(id.clone()) {
                changed = true;
            }
            let incoming_ts = patch.solved_at.get(id).copied().unwrap_or(now_epoch_secs);
            match self.solved_at.get_mut(id) {
                Some(existing) if incoming_ts > 0 && incoming_ts < *existing => {
                    *existing = incoming_ts;
                    changed = true;
                }
                None if incoming_ts > 0 => {
                    self.solved_at.insert(id.clone(), incoming_ts);
                    changed = true;
                }
                _ => {}
            }
        }
        for id in &patch.explored {
            if !is_safe_id(id) {
                continue;
            }
            if self.explored.insert(id.clone()) {
                changed = true;
            }
        }
        changed
    }
}

#[derive(Clone, Debug, Default, Deserialize)]
#[serde(default)]
pub struct ProgressPatch {
    pub solved: Vec<String>,
    pub solved_at: BTreeMap<String, u64>,
    pub explored: Vec<String>,
}

#[derive(Clone)]
pub struct ProgressStore {
    root: PathBuf,
    lock: Arc<Mutex<()>>,
}

impl ProgressStore {
    pub fn new(root: PathBuf) -> Self {
        Self {
            root,
            lock: Arc::new(Mutex::new(())),
        }
    }

    fn progress_path(&self) -> PathBuf {
        self.root.join(PROGRESS_FILENAME)
    }

    fn solution_path(&self, id: &str) -> Result<PathBuf, String> {
        if !is_safe_id(id) {
            return Err("Invalid problem id.".to_string());
        }
        Ok(self.root.join(SOLUTIONS_DIRNAME).join(format!("{id}.py")))
    }

    pub fn load(&self) -> Result<ProgressData, String> {
        let _guard = self
            .lock
            .lock()
            .map_err(|_| "Progress store lock poisoned.".to_string())?;
        self.load_unlocked()
    }

    pub fn merge_and_save(&self, patch: &ProgressPatch) -> Result<ProgressData, String> {
        let _guard = self
            .lock
            .lock()
            .map_err(|_| "Progress store lock poisoned.".to_string())?;
        let mut data = self.load_unlocked()?;
        if data.merge_patch(patch, current_epoch_secs()) {
            self.save_unlocked(&data)?;
        }
        Ok(data)
    }

    pub fn mark_solved(&self, id: &str) -> Result<ProgressData, String> {
        let patch = ProgressPatch {
            solved: vec![id.to_string()],
            solved_at: BTreeMap::new(),
            explored: Vec::new(),
        };
        self.merge_and_save(&patch)
    }

    pub fn load_solution(&self, id: &str) -> Result<Option<String>, String> {
        let path = self.solution_path(id)?;
        let _guard = self
            .lock
            .lock()
            .map_err(|_| "Progress store lock poisoned.".to_string())?;
        match fs::read_to_string(&path) {
            Ok(code) => Ok(Some(code)),
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(None),
            Err(error) => Err(format!("Could not read saved solution: {error}")),
        }
    }

    pub fn save_solution(&self, id: &str, code: &str) -> Result<(), String> {
        let path = self.solution_path(id)?;
        let _guard = self
            .lock
            .lock()
            .map_err(|_| "Progress store lock poisoned.".to_string())?;
        write_atomic(&path, code.as_bytes())
    }

    pub fn delete_solution(&self, id: &str) -> Result<(), String> {
        let path = self.solution_path(id)?;
        let _guard = self
            .lock
            .lock()
            .map_err(|_| "Progress store lock poisoned.".to_string())?;
        match fs::remove_file(&path) {
            Ok(()) => Ok(()),
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(()),
            Err(error) => Err(format!("Could not remove saved solution: {error}")),
        }
    }

    fn load_unlocked(&self) -> Result<ProgressData, String> {
        let path = self.progress_path();
        let raw = match fs::read_to_string(&path) {
            Ok(content) => content,
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
                return Ok(ProgressData::new());
            }
            Err(error) => return Err(format!("Could not read progress file: {error}")),
        };
        let mut data: ProgressData = serde_json::from_str(&raw)
            .map_err(|error| format!("Could not parse progress file: {error}"))?;
        if data.schema_version == 0 {
            data.schema_version = SCHEMA_VERSION;
        }
        Ok(data)
    }

    fn save_unlocked(&self, data: &ProgressData) -> Result<(), String> {
        let bytes = serde_json::to_vec_pretty(data)
            .map_err(|error| format!("Could not encode progress file: {error}"))?;
        write_atomic(&self.progress_path(), &bytes)
    }
}

fn is_safe_id(id: &str) -> bool {
    !id.is_empty()
        && id
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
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
    if let Err(error) = fs::rename(&temp, target) {
        let _ = fs::remove_file(&temp);
        return Err(format!(
            "Could not save {} atomically: {error}",
            target.display()
        ));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_store_dir(name: &str) -> PathBuf {
        let stamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default()
            .as_nanos();
        std::env::temp_dir().join(format!(
            "logits-progress-test-{name}-{}-{stamp}",
            std::process::id()
        ))
    }

    #[test]
    fn empty_store_returns_default_progress() {
        let dir = temp_store_dir("empty");
        let store = ProgressStore::new(dir.clone());
        let loaded = store.load().expect("load empty progress");
        assert_eq!(loaded.schema_version, SCHEMA_VERSION);
        assert!(loaded.solved.is_empty());
        assert!(loaded.explored.is_empty());
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn merge_unions_ids_and_keeps_earliest_solved_timestamp() {
        let dir = temp_store_dir("merge");
        let store = ProgressStore::new(dir.clone());

        let first = ProgressPatch {
            solved: vec!["reverse-integer".to_string()],
            solved_at: BTreeMap::from([("reverse-integer".to_string(), 200)]),
            explored: vec!["last-digit".to_string()],
        };
        store.merge_and_save(&first).expect("first merge");

        let second = ProgressPatch {
            solved: vec!["reverse-integer".to_string(), "check-even-or-odd".to_string()],
            solved_at: BTreeMap::from([
                ("reverse-integer".to_string(), 100),
                ("check-even-or-odd".to_string(), 300),
            ]),
            explored: vec!["modulo-remainder".to_string(), "../bad".to_string()],
        };
        let merged = store.merge_and_save(&second).expect("second merge");

        assert!(merged.solved.contains("reverse-integer"));
        assert!(merged.solved.contains("check-even-or-odd"));
        assert_eq!(merged.solved_at.get("reverse-integer"), Some(&100));
        assert_eq!(merged.solved_at.get("check-even-or-odd"), Some(&300));
        assert!(merged.explored.contains("last-digit"));
        assert!(merged.explored.contains("modulo-remainder"));
        assert!(!merged.explored.contains("../bad"));

        let reloaded = store.load().expect("reload progress");
        assert_eq!(reloaded, merged);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn solution_roundtrip_overwrite_and_delete() {
        let dir = temp_store_dir("solutions");
        let store = ProgressStore::new(dir.clone());

        assert_eq!(store.load_solution("check-even-or-odd").unwrap(), None);
        store
            .save_solution("check-even-or-odd", "print('first')")
            .expect("save first");
        store
            .save_solution("check-even-or-odd", "print('second')")
            .expect("overwrite second");
        assert_eq!(
            store.load_solution("check-even-or-odd").unwrap().as_deref(),
            Some("print('second')")
        );
        store
            .delete_solution("check-even-or-odd")
            .expect("delete solution");
        assert_eq!(store.load_solution("check-even-or-odd").unwrap(), None);
        assert!(store.save_solution("../escape", "bad").is_err());
        let _ = fs::remove_dir_all(&dir);
    }
}
