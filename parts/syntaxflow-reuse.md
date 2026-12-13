# SyntaxFlow Reuse Plan

> Notes from inspecting [Nissmo89/SyntaxFlow](https://github.com/Nissmo89/SyntaxFlow) at commit `040f0419378d512c532baf8c8cde6ab47cd5d6fe`. These are candidate reuse areas, not an implementation decision.

## Logits direction

Logits is a browser-based learning and problem-solving app launched by a lightweight local console program. The program runs a Rust backend, starts a server on an available local port, and opens the UI in a browser. No desktop GUI is required. Reuse suitable editor assets and the Wasmer execution workflow while giving Logits its own beginner-first learning flow and visual identity.

## What SyntaxFlow currently contains

- A Qt 6 C++ desktop application that hosts a web editor in Qt WebEngine.
- A `web_editor/` folder with CodeMirror, language modes, themes, and editor UI assets.
- C++ code for problem data, templates, test cases, execution, output, and progress.
- WebAssembly-based local execution through Wasmer packages. The Python runner invokes Wasmer locally; this is not the same as executing learner code inside a browser's WebAssembly runtime.
- `httpserver.h` serves static files on localhost using an available port. The desktop application embeds the web UI and connects it to C++ with Qt WebChannel.

## Candidate reusable pieces

| Capability | SyntaxFlow paths | Notes for Logits |
|---|---|---|
| Code editor and syntax highlighting | `web_editor/` | Reuse editor assets selectively; check each asset's own license and attribution. |
| Python code execution | `python_runner.cpp/.h`, `embedded_runner.h`, `code_runner.cpp/.h` | Logits invokes Wasmer from Rust for the first slice, following the same local execution workflow. These C++ files remain reference material rather than compiled dependencies. |
| WASM-backed C/C++ runner, if ever needed | `wasm_runner.cpp/.h` | Not a beta need while Python is the only planned language. |
| Language and starter-code configuration | `language_config.*`, `language_registry.*`, `backend.*` | Potential source for reusable configuration patterns; trim multi-language support for Python-first beta. |
| Problem execution, test cases, and generated drivers | `code_runner.*`, `driver_generator.*`, `output_normalizer.h`, `problems/`, `problems.json` | Reuse behavior or data patterns after adapting content and schema to Logits' teaching format. |
| Local static file serving | `httpserver.h` | Useful reference for localhost binding and port selection, but it only serves files. |
| UI-to-backend bridge | `web_workspace.*`, Qt WebChannel setup in `mainwindow.cpp` | Bound to Qt's embedded web view; a normal browser needs a local HTTP API or another browser/server bridge. |

## Work Logits still needs

- A local server API for running code, returning results, and loading problem and lesson content from the external browser UI.
- Logits' own console app entry point and launch behavior, including selecting an available port and opening the browser.
- The beginner teaching experience: guided introduction, concept lessons, interactive playgrounds, and optional **“What do I need first?”** maps.
- Content definitions that connect problems, concepts, lesson pages, and optional subproblems.
- A portable way to package the Wasmer CLI and pre-cache the Python WASI runtime.

## Portability and packaging notes

- SyntaxFlow's CMake project depends on Qt 6 and has native desktop UI dependencies. The separate headless CMake target builds a test runner, not a ready-made browser server/API.
- Its Wasmer engine packages can be downloaded on first use or precached at build time. This affects first-run network needs, package size, and portability.
- The checked-out `headless_src/` entries inspected for this note include absolute-path symlinks, so they should not be treated as portable source copies without checking/fixing their targets.
- Keep the Logits browser UI separate from the C++ execution/service layer so the educational UI can evolve without carrying the Qt desktop shell.

## Reuse and licensing

No top-level `LICENSE` file was present in the inspected checkout. If this is your project, decide and document the license for SyntaxFlow and Logits; if any code or assets belong to others, confirm their licenses and attribution terms before redistributing them. GitHub explains that without a license, normal copyright restrictions apply: [GitHub Docs: Licensing a repository](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/licensing-a-repository).

## Current decisions and open items

- **Chosen:** Rust local server and judge, no Qt desktop GUI, CodeMirror editor assets, local Wasmer CLI with Python WASI package.
- **Open:** Portable Wasmer packaging and offline runtime caching.
- **Open:** Confirm the license/ownership status of SyntaxFlow code; CodeMirror itself is MIT licensed and its notice is included with the copied editor assets.
