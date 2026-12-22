# Persistence, Content Updates, and Sync

> Stability and persistence roadmap for Logits — designed to stay local-first with zero required backend server.

## Overview

Previously, Logits loaded problems only from the local `content/problems/` folder and saved learner progress/code only inside browser `localStorage`. Because the server defaulted to a random port (`--port 0`), each launch could use a different browser origin and appear to lose solved problems and saved drafts.

This plan keeps **local disk as the source of truth** under the user data directory (`%LOCALAPPDATA%\Logits\` on Windows, `~/Library/Application Support/Logits/` on macOS, or `$XDG_DATA_HOME/logits/` / `~/.local/share/logits/` on Linux) and layers optional GitHub-based updates and backup on top.

## Named Features

### 1. Stable Local Port *(implemented)*
- Prefer a fixed loopback port (`8765`) when `--port` is not explicitly passed.
- Fall back to an OS-assigned port (`0`) only if `8765` is already in use.
- Keeps browser bookmarks, UI preferences, and origin-scoped state stable across restarts.

### 2. Local Progress Vault *(implemented)*
- Store learner progress atomically on disk instead of relying on browser `localStorage`:
  - `progress.json` — `schema_version`, `solved` IDs, `solved_at` Unix timestamps, and `explored` concept IDs.
  - `solutions/<problem-id>.py` — latest/accepted Python code per problem.
- Atomic writes (sibling temp file + rename) prevent partial/corrupted files on crashes.
- API endpoints:
  - `GET /api/progress` — read merged progress state.
  - `POST /api/progress` — merge solved/explored entries (union semantics, never wipes existing progress).
  - `GET /api/solutions/{id}` — load saved Python code for a problem.
  - `PUT /api/solutions/{id}` — save Python code draft for a problem.
  - `DELETE /api/solutions/{id}` — remove saved draft when resetting to starter code.
- `POST /api/check` automatically records accepted full submissions (`mode != "examples"`) and saves the accepted code on the backend.
- Browser UI automatically migrates any existing `localStorage` progress and drafts into the vault on load.
- Optional override: `LOGITS_USER_DATA_DIR` redirects the vault location (used for testing or portable setups).

### 3. Runtime Self-Heal *(implemented)*
- Replace permanent `OnceLock` error caching in `src/runner.rs` with retryable mutex-guarded state so a transient runtime setup failure recovers on the next run without restarting the server.
- Clean up stale `.tmp*` and `.part` files older than 1 hour inside `runtime/` while never touching active downloads or `python-3.13.18.webc`.

### 4. Content Feed Sync *(implemented)*
- Generate `content/manifest.json` from `content/problems/` with:
  ```powershell
  node tools/build-manifest.mjs
  ```
  (Use `--check` in CI to verify the manifest matches current problem files.)
- Manifest format:
  ```json
  {
    "version": 4,
    "schema_version": 1,
    "problems": [
      { "id": "check-even-or-odd", "sha256": "...", "path": "problems/check-even-or-odd/problem.json" }
    ]
  }
  ```
- Default feed URL: `https://raw.githubusercontent.com/Nissmo89/Logits/main/content/manifest.json` (overridable via `LOGITS_FEED_URL`; auto-check on startup can be disabled with `LOGITS_DISABLE_AUTO_SYNC=1`).
- `src/feed.rs` fetches the manifest on startup (non-blocking background thread) and via the **Data & Sync** dialog (`Saved locally` pill on the problems page).
- Downloads only new or modified `problem.json` files into `<data-dir>/content/problems/`, verifies SHA-256 + JSON validity + `schema_version`, and writes atomically.
- Merges bundled problems with downloaded overlay (overlay wins on matching `id`) and degrades gracefully when offline.
- API endpoints: `GET /api/content/status`, `POST /api/content/sync`.

### 5. Portable Progress Backup *(planned)*
- Add **Export backup (.json)** and **Import backup (.json)** actions for learners who do not use GitHub.
- Import uses the same union/timestamp merge logic as Local Progress Vault so restoring never deletes newer local progress.

### 6. GitHub Progress Sync *(planned)*
- Optionally sync `<data-dir>/progress.json` and `solutions/<problem-id>/solution.py` to a user-owned GitHub repository (for backup and beginner coding portfolio).
- Keep Local Progress Vault primary so offline practice always works.
- Merge rules:
  - `solved` and `explored` sets: union across devices.
  - `solved_at`: keep earliest accepted timestamp.
  - `solutions/<problem-id>.py`: keep latest updated version (avoid silent overwrites).
- Auth path:
  - MVP: fine-grained Personal Access Token (single-repo Contents read/write) stored in OS keychain / local config.
  - Follow-up: **GitHub OAuth Device Flow** (no client secret needed in a local app).
