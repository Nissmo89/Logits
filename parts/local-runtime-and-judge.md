# Local Runtime and Judge

> First implementation notes for the local console server and solution checker.

## Chosen shape

- The app starts from a Rust console executable.
- It binds its HTTP server to `127.0.0.1` on an available port and serves the browser UI and a small JSON API.
- The browser handles lessons, playground interactions, the problem map, and the code editor.
- The Rust backend writes learner code into a temporary directory and calls Wasmer with `--offline` against a local `python-3.13.18.webc` downloaded once from `python/python@=3.13.18` (because Wasmer 7.x `--offline` skips the registry cache and only resolves local sources).
- The checker compares normalized standard output against the problem's expected output for each oracle case.
- The local development machine has Wasmer `7.6.0` and can save `python-3.13.18.webc` into `%LOCALAPPDATA%\Logits\runtime\` (or supply `LOGITS_PYTHON_WEBC` / bundled `tools/wasmer/python-3.13.18.webc`). Runtime packaging is still a follow-up.

## Initial API

- `GET /api/health` — local server readiness.
- `GET /api/problems` — problem list.
- `GET /api/problems/{id}` — problem statement, lesson, examples, flow, concepts, starter code, and test cases.
- `POST /api/check` — run visible example cases or all cases and return pass/fail results.

Problem content is stored in `content/problems/` so explanations and test cases can be edited without changing Rust server code.

## Guardrails in the first slice

- Bind only to loopback.
- Check request host/origin against the local app address.
- Mount only a fresh temporary directory into the WASI run.
- Do not give learner code network access or access to project files.
- Stop a run after its time limit or 1 MB of combined output.
- Keep hidden case inputs and expected results out of responses sent to the browser.
- Save editor text and explored lesson concepts in local browser storage; no account service is part of this slice.

## First problem and oracle

`content/problems/reverse-integer.json` defines the reverse-digits problem. It includes two visible examples and hidden checks for zero, an internal zero, and a one-digit number. The supported input range is non-negative integers.

The standard loop solution and the `math.log10` approach discussed with the learner both passed all five cases. A deliberately wrong constant-output program failed four cases, including the visible examples.

## Open follow-ups

- Package the Wasmer executable for supported platforms.
- Decide how the Python WASI package is pre-cached for an offline first launch.
- Improve test output presentation and add reusable problem harness variants as more problem formats are selected.
- Replace the current concept-path placeholder content with a broader beginner curriculum.
