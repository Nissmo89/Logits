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
- Network during first setup if the pinned Python WASI package `python/python@=3.13.18` is not already in Wasmer's local cache.

Install Wasmer using the [official instructions](https://docs.wasmer.io/install/). Logits prepares Python when the app starts: it first checks Wasmer's default local cache offline, and only downloads the package if that check misses. The package and compiled artifacts stay in Wasmer's own cache for later launches.

To prepare Python manually while online, run:

```powershell
wasmer run python/python@=3.13.18 -- -c "print(1 + 1)"
```

## Run

```powershell
cargo run
```

The app binds to loopback on an available port, prints the local URL, and opens it in the default browser. Use `cargo run -- --no-browser` to only print the URL, or `cargo run -- --port 8765` to request a fixed port.

Submissions run in offline mode. Each submission starts one Wasmer/Python guest for its selected test cases, avoiding one Wasmer launch per test. Cases receive separate learner namespaces and standard streams, while the submission's temporary workspace is removed afterward. A 15-second execution budget is applied per selected case, and combined output is capped at 1 MB. The app server binds only to `127.0.0.1`.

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
