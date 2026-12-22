# Desktop App and Windows Installer

## Goal

Turn Logits into a normal desktop application so a beginner can double-click one application and learn without seeing a terminal or a separate browser window.

The current browser UI and Rust HTTP API remain the product surface. Tauri provides the desktop shell and owns the backend process.

```text
Logits.exe
  ├─ starts the existing Rust backend in-process
  ├─ opens a Tauri WebView window at the local backend URL
  ├─ serves the existing web/ UI and API
  └─ shuts the backend down when the app exits
```

## Implementation rules

- Keep `src/main.rs` usable as the developer CLI (`cargo run` still works).
- Reuse the existing `tiny_http` server and `/api/*` routes before considering a full command/API rewrite.
- Bundle `web/` and bundled `content/` as application resources.
- Keep learner data in the normal per-user data directory, not inside the install directory.
- Treat content feed sync as a runtime feature; users should not need a new installer for new problems.
- Do not make the installer depend on a terminal window.
- Fail with a visible, actionable desktop error if WebView2, bundled resources, or the Python runner cannot be prepared.

## Installer target

The primary Windows artifact is a Tauri NSIS setup executable. The installer should:

1. Install Logits for the current user without requiring administrator access.
2. Create a Start Menu shortcut and an optional Desktop shortcut.
3. Ensure WebView2 is available, using Tauri's supported bootstrapper/installer path.
4. Bundle the web UI, bundled problem content, app icon, and any runtime files explicitly selected for distribution.
5. Launch the installed desktop app without opening a console window.
6. Preserve learner data across app upgrades and uninstalls where Windows permits it.

An installer is preferred over distributing a raw EXE because WebView2 and future runtime dependencies need a reliable installation path. A truly self-contained offline build may bundle the fixed WebView2 runtime, but that substantially increases installer size.

## Milestones

### 1. Desktop shell

- Add a `src-tauri/` Tauri v2 application.
- Start the existing backend from Tauri setup.
- Create a WebView window pointed at the backend's loopback URL.
- Stop the backend on Tauri exit.
- Keep the CLI server path working.

### 2. Resources and data

- Bundle `web/` and `content/` through `tauri.conf.json` resources.
- Resolve bundled resources from Tauri's resource directory in packaged builds.
- Keep downloaded overlays, progress, solutions, and runtime cache in per-user data.
- Test development paths separately from installed paths.

### 3. Windows packaging

- Configure product name, identifier, version, icon, NSIS installer, and shortcuts.
- Build the installer on Windows with `cargo tauri build`.
- Install it on a clean Windows test machine or VM.
- Verify first launch, second launch, upgrade, uninstall, and WebView2 bootstrap behavior.

Developer commands:

```powershell
# Default command: run the desktop app in its own window
cargo run

# Run the legacy browser/server development mode explicitly
cargo run --bin logits-cli

# Run the desktop shell through the Tauri CLI with hot reload
npx --yes @tauri-apps/cli@latest dev

# Build the Windows NSIS installer
npx --yes @tauri-apps/cli@latest build --bundles nsis
```

The repository also contains `.github/workflows/windows-installer.yml`, which builds and uploads the NSIS installer on demand or for `v*` tags. The local build requires NSIS to be available or downloadable; the GitHub runner supplies that packaging toolchain.

### 4. Runtime hardening

- Show a desktop-friendly error instead of silently failing when startup cannot continue.
- Ensure closing the app window stops the local server.
- Ensure a second launch does not leave an orphaned server or collide with a stale port.
- Add smoke tests for the backend lifecycle and packaged resource lookup.

## Acceptance checklist

- A learner can install Logits without Rust, Node, Wasmer, or a terminal.
- Double-clicking the installed shortcut opens one Logits window.
- Closing the window fully stops the backend.
- Problems, progress, saved solutions, content sync, and code execution continue to work.
- Adding/editing a GitHub problem still reaches installed clients through the content feed.
- A new installer version does not delete learner data.
- `cargo test` still passes for the CLI/backend code.
- The Windows installer is tested on a clean machine before release.
