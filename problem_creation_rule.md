# Logits problem creation rules

This is the authoring contract for new Logits problems. A problem must be usable by the current Python editor and local judge without requiring Rust or frontend changes.

## Folder layout

Create one folder per problem:

```text
content/problems/<problem-id>/
└── problem.json
```

The folder name and JSON `id` must match. IDs use lowercase kebab-case or snake_case and may contain only letters, numbers, `-`, and `_`.

Future problem-specific playground logic and assets may be added inside this folder, but they are not part of the current runtime contract:

```text
content/problems/<problem-id>/
├── problem.json
├── assets/       # optional future images/data
└── playground/   # optional future visual logic
```

Do not add a reference solution file yet. The learner's `starter_code` is executed against `test_cases`; a reference solution is not currently used by the judge.

## JSON contract

Use this shape for every new `problem.json`:

```json
{
  "id": "summary-ranges",
  "title": "Summary ranges",
  "difficulty": "Easy",
  "category": "Algorithms",
  "tags": ["Array"],
  "summary": "Combine consecutive values into the smallest set of ranges.",
  "description": "Given a sorted unique integer array, print the smallest ranges that cover every value exactly once.",
  "input_format": "One line containing a JSON-like array of integers.",
  "output_format": "One line containing the resulting list of range strings.",
  "estimated_minutes": 15,
  "hints": [],
  "method": {
    "name": "summary_ranges",
    "language": "python",
    "mode": "stdin"
  },
  "lesson": {
    "eyebrow": "Look for consecutive values",
    "heading": "Extend one range at a time",
    "body": "Explain the core idea before the learner writes the solution.",
    "steps": [
      {
        "label": "Start",
        "code": "start = nums[i]",
        "detail": "Begin a range at the first value not already covered."
      }
    ]
  },
  "concepts": [
    {
      "id": "scan-array",
      "title": "Scan an array",
      "summary": "Move through values once while keeping the needed state."
    }
  ],
  "flow": [
    "Read the next value",
    "Extend or close the current range",
    "Repeat until the array ends"
  ],
  "examples": [
    {
      "input": "0 1 2 4 5 7\n",
      "output": "0->2, 4->5, 7\n",
      "explanation": "Consecutive values belong to the same range."
    }
  ],
  "starter_code": "# Read input and write your solution here\n",
  "test_cases": [
    {
      "name": "example_1",
      "visibility": "example",
      "input": "0 1 2 4 5 7\n",
      "expected": "0->2, 4->5, 7\n"
    },
    {
      "name": "empty",
      "visibility": "hidden",
      "input": "\n",
      "expected": "\n"
    }
  ],
  "runner": {
    "language": "python",
    "mode": "stdin",
    "caller_code": null,
    "time_limit_ms": 15000
  }
}
```

## Required fields

- `id`: stable problem identifier; do not change it after publishing.
- `title`: short sentence-case title.
- `difficulty`: `Starter`, `Easy`, `Medium`, or `Hard`. The loader also accepts the legacy name `level`.
- `summary`: one short sentence for the problem list.
- `description`: plain text problem statement. Do not put HTML in it yet; the current UI renders it as text.
- `input_format` and `output_format`: tell the learner exactly what stdin and stdout contain.
- `estimated_minutes`: positive integer.
- `examples`: visible examples shown in the Problem tab.
- `starter_code`: executable Python stdin/stdout starter code.
- `test_cases`: the cases used by the Rust judge.
- `runner.caller_code`: reserved judge-side wrapper code; use `null` for the current stdin runner.
- `lesson`: beginner-oriented explanation with `heading`, `body`, and ordered `steps`.
- `concepts`: prerequisite or supporting ideas used by the roadmap and Learning page.
- `flow`: short ordered explanation of the solving process.

## Test case rules

The current runner is Python stdin/stdout. Therefore:

- `input` must be a string passed to stdin.
- `expected` must be the exact expected stdout string before normalization.
- Include a `name` for every case.
- Use `visibility: "example"` for cases shown to learners.
- Use `visibility: "hidden"` for cases used only for checking.
- Include edge cases: empty input, zero, one item, boundaries, duplicates, negative values, or other cases relevant to the problem.
- Keep examples duplicated in `examples` and `test_cases` because the current UI and judge use separate fields.
- Do not put hidden inputs or expected outputs into UI-facing fields.

## Learner code versus caller code

`starter_code` is learner-facing. It must look like the small Python script a beginner would write and run locally.

For scalar values on separate input lines, prefer direct reads:

```python
a = int(input())
b = int(input())
```

For one space-separated collection, use the simplest matching read:

```python
numbers = list(map(int, input().split()))
```

Keep learner-facing lesson snippets equally direct; show the same simple `input()` reads the learner should use instead of hidden runner plumbing.

Do not put judge plumbing into `starter_code`. Avoid `import sys`, `sys.stdin.read()`, manual token indexes, `if len(data)` guards, `try/except` input wrappers, command-line parsers, JSON decoding, or unnecessary `solve()`/method signatures unless the problem genuinely requires that construct. The input format should make the expected reads obvious.

If a future runner needs a wrapper, put it in `runner.caller_code`. That code is judge-side and must never be pasted into the learner's starter template. For the current Python stdin runner, `runner.caller_code` must be `null`; the Rust runner already supplies each test case through stdin.

`runner.caller_code` is intentionally separate so a future function-style or visual runner can add its own invocation code without making the learner's code noisy. Do not invent caller code for the current stdin mode.

The backend trims surrounding output whitespace and normalizes Windows line endings, but the expected output should still be written clearly and consistently.

## Content rules

- Write for a beginner: explain the goal, input, output, and constraints before the solution pattern.
- Keep the `summary` short enough for a problem row.
- Keep `description` focused on the task; put teaching material in `lesson`.
- Give each lesson step one idea and one small code line.
- Make `concepts` reusable and specific, such as `last-digit`, `scan-array`, or `count-frequency`.
- Do not include a complete solution in `lesson`, `hints`, or `starter_code`.
- Use `hints` for progressive nudges, not a hidden answer. The current UI stores them for future use.
- `method`, `runner`, `category`, and `tags` are metadata and future-proofing; unknown extra fields are safe, but the required fields above must remain present.

## Current execution model

The server scans `content/problems/` and accepts either the new folder format or legacy root-level JSON files. New problems must use the folder format. After adding a folder, refresh the Problems page; no Rust registration is required.

The current judge runs the learner's Python code separately for each test case through Wasmer. It supports stdin/stdout scripts only. Function-call manifests, language-specific call templates, custom checkers, and visual playground code are reserved for a future runner extension.

## Completion checklist

- [ ] Folder name and `id` match.
- [ ] JSON is valid.
- [ ] All required fields are present.
- [ ] `starter_code` runs with the documented input format.
- [ ] `starter_code` contains only simple learner-facing input setup and the intended TODO.
- [ ] Any judge wrapper is separate in `runner.caller_code`, never mixed into `starter_code`.
- [ ] At least two visible examples exist when the problem allows them.
- [ ] Hidden edge cases cover likely implementation mistakes.
- [ ] Every test case has `name`, `visibility`, `input`, and `expected`.
- [ ] Lesson steps do not reveal the full solution.
- [ ] The problem appears after refreshing `/problems.html`.

## OpenRouter problem agent

The repository includes `tools/problem-agent.mjs`. It uses this document as the OpenRouter system prompt, reads names from `content/problems/problems_name.txt`, validates the returned JSON, and writes only to `content/problems/<id>/problem.json`.

### Importing folder-based source collections

The agent can also import a collection whose folders contain a `readme.md` problem statement and one or more language solution files. The current SoloLearn checkout is at `resource/sololearn/Code Coach/` and can be selected with:

```powershell
node tools/problem-agent.mjs --source sololearn --index 1
node tools/problem-agent.mjs --source sololearn --all --start 1 --count 5
```

For each source folder, the agent sends the README problem section and one reference solution to the model. Python is preferred; if Python is unavailable, the first supported language is used as authoring reference. The reference solution is used to derive accurate examples and hidden expected outputs, but must not appear in the learner's `starter_code`, hints, lesson, or generated JSON. The generated problem remains Python stdin/stdout and follows the same simple learner-code rules above.

Use `--source-dir PATH` for another folder collection with the same layout. The source folder name becomes the problem title, and `slugify()` creates the Logits problem id.

Put the credentials in the ignored project-root `.env` file:

```dotenv
OPENROUTER_API_KEY=your-key
OPENROUTER_MODEL=openrouter/auto
OPENROUTER_FALLBACK_MODELS=
OPENROUTER_DISCOVER_MODELS=true
OPENROUTER_FREE_ONLY=true
```

The agent tries `openrouter/auto` first, then configured fallback models, then discovers free text-capable models from OpenRouter when a model is busy, rate-limited, unavailable, out of credits, or returns a transient server error. It retries a failing model before moving to the next one. Set `OPENROUTER_FREE_ONLY=false` if the account has credits and paid fallbacks are desired.

Generate one problem first:

```powershell
node tools/problem-agent.mjs --name "Check Even or Odd"
```

Generate by numbered entry:

```powershell
node tools/problem-agent.mjs --index 1
```

Generate a controlled batch:

```powershell
node tools/problem-agent.mjs --all --start 1 --count 5 --delay-ms 1000
```

Preview prompts without using the API:

```powershell
node tools/problem-agent.mjs --index 1 --dry-run
```

The agent never overwrites an existing problem unless `--force` is supplied. It does not write API keys, reference solutions, HTML descriptions, function-call manifests, or playground code. Those are intentionally deferred until the runner and visual-playground contracts are designed.
