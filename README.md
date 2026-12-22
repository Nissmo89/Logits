# Logits

Logits is a beginner-first coding practice app. It runs as a small local console server and opens its web UI in your browser. Python solutions run locally through the Wasmer WebAssembly runtime.

## Current vertical slice

- A short guided lesson and interactive number-reversal playground.
- A Python editor based on the CodeMirror assets in SyntaxFlow.
- A local server and a solution checker with sample and hidden oracle cases.
- An optional **What do I need first?** flow map with a digit-count subproblem.
- A small learning-path view that reuses the same concept explanations.

## Requirements

- Rust toolchain (edition 2024).
- Wasmer CLI 7.x on `PATH`, in its standard Windows install folder, or `LOGITS_WASMER` pointing to the executable.
- Network during first setup if `python-3.13.18.webc` is not already saved locally.

Install Wasmer using the [official instructions](https://docs.wasmer.io/install/). Logits keeps the pinned Python WASI package `python/python@=3.13.18` as a local `.webc` file so learner runs never query the registry after setup. On startup, Logits checks:

1. `LOGITS_PYTHON_WEBC`, if set.
2. `tools/wasmer/python-3.13.18.webc` next to the executable, if bundled.
3. The local app data folder (`%LOCALAPPDATA%\Logits\runtime\python-3.13.18.webc` on Windows, `~/Library/Application Support/Logits/runtime/python-3.13.18.webc` on macOS, or `$XDG_DATA_HOME/logits/runtime/python-3.13.18.webc` / `~/.local/share/logits/runtime/python-3.13.18.webc` on Linux).

If none exists, Logits downloads it once with `wasmer package download --validate`, then verifies it with `wasmer run --offline` (which also warms Wasmer's compiled module cache).

To download or test it manually while online:

```powershell
wasmer package download python/python@=3.13.18 --validate -o "$env:LOCALAPPDATA\Logits\runtime\python-3.13.18.webc"
wasmer run --offline "$env:LOCALAPPDATA\Logits\runtime\python-3.13.18.webc" -- -c "print(1 + 1)"
```

## Run

```powershell
cargo run
```

The app binds to loopback on an available port, prints the local URL, and opens it in the default browser. Use `cargo run -- --no-browser` to only print the URL, or `cargo run -- --port 8765` to request a fixed port.

Submissions run in offline mode. Each submission starts one Wasmer/Python guest for its selected test cases, avoiding one Wasmer launch per test. Cases receive separate learner namespaces and standard streams, while the submission's temporary workspace is removed afterward. A 15-second execution budget is applied per selected case, and combined output is capped at 1 MB. The app server binds only to `127.0.0.1`.

## Layout

See [parts/content-feed-sync.md](parts/content-feed-sync.md) for instructions on publishing new and updated problems.
See [parts/desktop-app.md](parts/desktop-app.md) for the Tauri desktop app and Windows installer plan.

The optional problem-source checkouts are Git submodules under `resource/`. Clone them with:

```powershell
git clone --recurse-submodules https://github.com/Nissmo89/Logits.git
```

For an existing clone, run `git submodule update --init --recursive` before using the SoloLearn source mode in `tools/problem-agent.mjs`.

- `src/` — Rust local server and Wasmer runner.
- `web/` — browser UI, editor assets, styles, and interactions.
- `content/problems/` — problem statement, lesson, flow, starter code, and oracle cases.
- `plans.md`, `parts/` — product direction and part-by-part plans.
