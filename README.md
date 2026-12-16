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
- Network on the first run so Wasmer can fetch the pinned Python WASI package `python/python@=3.13.18`, unless it is already cached.

Install Wasmer using the [official instructions](https://docs.wasmer.io/install/). To fetch the Python package before starting Logits, run:

```powershell
wasmer run python/python@=3.13.18 -- -c "print(1 + 1)"
```

## Run

```powershell
cargo run
```

The app binds to loopback on an available port, prints the local URL, and opens it in the default browser. Use `cargo run -- --no-browser` to only print the URL, or `cargo run -- --port 8765` to request a fixed port.

The first code run can take longer while Wasmer fetches the Python package. Later runs use the local cache. The runner passes only a temporary working directory to the sandbox and applies time and output limits. The app server binds only to `127.0.0.1`.

## Layout

The optional problem-source checkouts are Git submodules under `resource/`. Clone them with:

```powershell
git clone --recurse-submodules https://github.com/Nissmo89/Logits.git
```

For an existing clone, run `git submodule update --init --recursive` before using the SoloLearn source mode in `tools/problem-agent.mjs`.

- `src/` — Rust local server and Wasmer runner.
- `web/` — browser UI, editor assets, styles, and interactions.
- `content/problems/` — problem statement, lesson, flow, starter code, and oracle cases.
- `plans.md`, `parts/` — product direction and part-by-part plans.
