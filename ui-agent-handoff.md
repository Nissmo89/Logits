# Logits UI handoff

This is the current interface map for the agent improving the UI/UX. The app is a vanilla browser UI served by the Rust local server; it is not Streamlit or React. Each view is now a separate HTML page: only the welcome page has an animated symbol background; the remaining pages use a practical LeetCode-style learning and coding workspace.

## Source of truth

The complete live implementation remains in these files:

- [`web/index.html`](web/index.html) — all views, dialogs, controls, and mount points.
- [`web/style.css`](web/style.css) — design tokens, layout, responsive rules, and component styling.
- [`web/app.js`](web/app.js) — state, rendering, navigation, interactions, persistence, API calls, editor, and settings.
- [`web/theme.js`](web/theme.js) — persisted dark/light theme.
- [`web/symbols-bg.js`](web/symbols-bg.js) — WebGL2 animated programming-symbol backdrop.
- [`content/problems/reverse-integer.json`](content/problems/reverse-integer.json) — the current problem/lesson data rendered into the UI.

Current page split: `index.html` + `welcome.css` are welcome-only; `problems.html`, `workspace.html`, and `learning.html` load `professional.css`. The single background script is loaded only by `index.html`; `logits-ui.js` is no longer part of the runtime. Non-welcome pages use compact navigation, bordered content panes, table-style problem browsing, split editor/test panes, and structured learning cards.

The files below are a compact implementation handoff. Repeated SVG icon paths, repeated header markup, and standard vendor code are intentionally described once instead of duplicated.

## Stack and boot order

```html
<!-- web/index.html <head> -->
<script src="/theme.js"></script>
<link rel="stylesheet" href="/vendor/codemirror/codemirror.min.css">
<link rel="stylesheet" href="/style.css">

<!-- web/index.html before </body> -->
<script src="/vendor/codemirror/codemirror.min.js"></script>
<script src="/vendor/codemirror/modes/python.min.js"></script>
<script src="/vendor/codemirror/addons/closebrackets.min.js"></script>
<script src="/vendor/codemirror/addons/matchbrackets.min.js"></script>
<script src="/symbols-bg.js"></script>
<script src="/app.js"></script>
```

CodeMirror is the only editor dependency. The vendor files are standard minified assets and are not repeated here. `symbols-bg.js` is a self-contained WebGL2 renderer with a large embedded shader/data payload; the UI-facing API is `mount`, `set`, `pause`, `resume`, `registerTheme`, `themes`, and `fromVSCode`.

## Current page structure

Navigation is now document-based rather than a single-document view switch. `/` is welcome, `/problems.html` is the browser, `/workspace.html#problem/<id>` is the workspace, and `/learning.html` is the learning path. The workspace keeps `.hidden` for its internal Problem/Lesson/Results tabs.

```html
<body>
  <!-- Welcome / landing -->
  <div id="welcomeView" class="welcome-shell">
    <div id="welcomeBackdrop" class="welcome-backdrop" aria-hidden="true"></div>
    <header class="welcome-topbar">
      <a class="brand" id="welcomeBrand" href="#" aria-label="Logits home">
        <span class="brand-mark">L</span><span>logits<span class="brand-dot">.</span></span>
      </a>
      <nav class="topnav">
        <button class="nav-item" id="welcomeNavProblems">Problems</button>
        <button class="nav-item" id="welcomeNavLearning">Learning path</button>
      </nav>
      <button class="btn" id="openSettingsWelcome">Settings</button>
    </header>
    <main class="welcome-main">
      <section class="welcome-hero">
        <h1 class="welcome-title">logits<span class="brand-dot">.</span></h1>
        <p class="welcome-subtitle">Learn Python &amp; logic by seeing how it works.</p>
        <button class="btn btn-primary" id="enterBrowserBtn">Start solving →</button>
      </section>
    </main>
  </div>

  <!-- Problem browser -->
  <div id="browserView" class="hidden">
    <header class="header">[shared brand/nav, progress, local-save pill, settings]</header>
    <main class="browser-container">
      <section class="browser-hero">
        <h1>Problem Set</h1>
        <p>Select a problem to open the guided lesson, interactive playground, and Python workspace.</p>
      </section>
      <div class="list-toolbar">
        <div class="search-box" id="searchBox">
          <input id="searchInput" class="search-input" placeholder="Search problems..." aria-label="Search problems">
          <span class="search-hint">/</span>
          <button class="search-clear" id="searchClear" aria-label="Clear search">×</button>
        </div>
        <div class="dropdown" id="sortDropdown" data-controls="sortToggle">[sort menu]</div>
        <div class="dropdown" id="filterDropdown" data-controls="filterToggle">[level/status checkboxes]</div>
        <span id="problemsCount" class="problems-count">0</span>
        <button class="icon-btn pick-one" id="pickOneBtn" aria-label="Pick a random problem">[random]</button>
      </div>
      <div id="problemList" class="problem-list">
        <div class="list-header" id="listHeader">
          <span class="col-status"></span><span class="col-title">Problem</span>
          <span class="col-meta">Time</span><span class="col-difficulty">Level</span>
        </div>
        <div id="problemRows"></div>
      </div>
    </main>
  </div>

  <!-- Problem workspace -->
  <div id="workspaceView" class="workspace-shell hidden">
    <header class="toolbar">
      <button class="btn" id="backToBrowser">← Problems</button>
      <span id="toolbarTitle" class="toolbar-problem-title">Loading…</span>
      <span id="levelLabel" class="difficulty-badge diff-starter">Starter</span>
      <button class="btn btn-accent" id="mapButton">? What do I need first?</button>
      <button class="btn" id="runExamples">▶ Run Examples</button>
      <button class="btn btn-primary" id="checkSolution">✓ Check Solution</button>
      <button class="icon-btn" id="resetCode" aria-label="Reset starter code">↻</button>
      <button class="icon-btn" id="openSettingsWorkspace" aria-label="Open settings">[settings]</button>
    </header>

    <div class="main-workspace" id="mainWorkspace">
      <section class="left-pane" id="leftPane" aria-label="Problem and lesson">
        <div class="left-tabs" role="tablist">
          <button class="left-tab active" data-tab="problem" role="tab">Problem</button>
          <button class="left-tab" data-tab="lesson" role="tab">Lesson &amp; Playground</button>
          <button class="left-tab" data-tab="results" role="tab">
            Results <span id="resultsTabBadge" class="tab-badge hidden">0/0</span>
          </button>
        </div>

        <div id="tabProblem" class="left-tab-body">
          <h1 id="problemTitle" class="problem-title-h1">Loading problem…</h1>
          <p id="problemSummary" class="problem-summary-p"></p>
          <div class="section-label">Problem Statement</div>
          <p id="problemStatement" class="statement-p"></p>
          <div class="format-grid">
            <div class="format-box"><span>INPUT</span><p id="inputFormat"></p></div>
            <div class="format-box"><span>OUTPUT</span><p id="outputFormat"></p></div>
          </div>
          <div class="section-label">Examples</div>
          <div id="examplesList" class="examples-list"></div>
        </div>

        <div id="tabLesson" class="left-tab-body hidden">
          <div class="lesson-intro-card"><h2 id="lessonHeading">Learn the pattern</h2><p id="lessonBody"></p></div>
          <div class="section-label">Step-by-step pattern</div>
          <div id="lessonSteps" class="lesson-steps"></div>
          <div class="section-label">Interactive Playground</div>
          <div class="playground" id="playground">
            <h3>Watch the number change</h3>
            <label>n = <input id="playNumber" type="number" min="0" max="999999" value="123"></label>
            <button class="btn btn-accent" id="traceButton">Show the steps</button>
            <button class="btn" id="resetTrace">Reset</button>
            <div id="traceOutput" class="trace-output">Choose a number and step through the loop.</div>
          </div>
        </div>

        <div id="tabResults" class="left-tab-body hidden" aria-live="polite">
          <div class="submissions-summary">
            <div><div id="resultTitle" class="sub-status">Ready when you are</div><div id="resultHint"></div></div>
            <span id="resultCount" class="sub-metrics">No runs yet</span>
          </div>
          <div id="resultsCaseGrid" class="sub-case-grid"></div>
          <div id="resultsDetailBox"></div>
        </div>
      </section>

      <div class="resizer-v" id="resizerV" role="separator" aria-orientation="vertical"></div>

      <section class="right-pane" id="rightPane" aria-label="Python workspace">
        <div class="top-pane" id="topPane">
          <div class="editor-header">[solution.py, saved indicator, keyboard hint, Python 3 · WASI]</div>
          <div id="editorMount" class="editor-mount">
            <textarea id="codeEditor" spellcheck="false" aria-label="Python code editor"></textarea>
          </div>
        </div>
        <div class="resizer-h" id="resizerH" role="separator" aria-orientation="horizontal"></div>
        <div class="bottom-pane" id="bottomPane">
          <div class="testcase-header"><span>Test Cases</span><span id="bottomStatus">Examples</span></div>
          <div id="bottomCaseBar" class="case-list-bar"></div>
          <div id="bottomCaseContent" class="case-content"></div>
        </div>
      </section>
    </div>
  </div>

  <!-- Learning path -->
  <div id="learningView" class="hidden">
    <header class="header">[shared brand/nav + settings]</header>
    <main class="learning-shell">
      <div class="learning-intro">
        <div class="section-label">YOUR LEARNING PATH</div>
        <h1>Build your logic, one idea at a time.</h1>
        <p>Short lessons and small experiments help you understand the tools behind each problem.</p>
      </div>
      <div class="path-section-head"><div><div id="topicCount" class="section-label"></div><h2>Working with numbers</h2></div><span class="path-progress">0 of 4 explored</span></div>
      <div id="topicCards" class="topic-cards"></div>
      <button class="btn btn-accent" id="backToProblem">Go to the practice problem →</button>
    </main>
  </div>

  <!-- Dialogs -->
  <dialog id="needsDialog" class="needs-dialog">
    <div class="dialog-head"><div><div class="section-label">A FRIENDLY ROADMAP</div><h2>What do I need first?</h2></div><button id="closeDialog" class="icon-btn">×</button></div>
    <p class="dialog-intro">This problem uses a few small ideas. Explore whichever one would help you feel ready.</p>
    <div class="flow-title"><span>THE FLOW</span><button id="showHow" class="btn" aria-expanded="false">Show me how it comes together +</button></div>
    <div id="flowSteps" class="flow-steps"></div>
    <div id="howPanel" class="how-panel hidden"><h3>One way to solve it</h3><ol id="flowExplanation"></ol></div>
    <div class="concept-heading"><span>IDEAS TO EXPLORE</span><span class="optional-tag">optional</span></div>
    <div id="conceptCards" class="concept-cards"></div>
    <div class="digit-quiz"><div><b>Quick subproblem</b><p>How many digits are in <code>5072</code>?</p></div><div class="quiz-control"><input id="digitAnswer" type="number"><button id="checkDigitAnswer" class="btn">Check</button></div><div id="digitFeedback" class="quiz-feedback"></div></div>
  </dialog>

  <dialog id="settingsDialog" class="settings-dialog">
    <header class="settings-header"><div class="settings-title-group"><h2>Appearance</h2><span class="settings-subtitle">Customize the learning space</span></div><button id="closeSettingsBtn" class="icon-btn">×</button></header>
    <div class="settings-body">
      <div class="settings-controls">
        <section class="settings-section"><div class="settings-section-title">App mode</div><div id="appModeGroup" class="segmented-control"><button class="seg-btn" data-mode="dark">Dark</button><button class="seg-btn" data-mode="light">Light</button></div></section>
        <section class="settings-section"><div class="settings-section-title">Backdrop</div><select id="bgThemeSelect" class="settings-select"></select><label><input id="bgHighlightCheck" type="checkbox"> Highlight on hover</label><div id="bgSlidersList" class="settings-sliders"></div><input id="vscodeThemeFile" type="file" accept=".json,.jsonc" hidden><button id="loadVSCodeThemeBtn" class="btn">Load VS Code theme</button><button id="resetSettingsBtn" class="btn">Reset</button></section>
      </div>
      <div class="settings-preview"><div class="settings-preview-stage"><div id="settingsPreviewCanvas" class="settings-preview-canvas"></div><div class="settings-preview-overlay"><div class="preview-mini-card"><span class="preview-mini-pill">LOGIC / PYTHON</span><strong>See the idea work.</strong><p>Adjust the backdrop while keeping the interface readable.</p></div></div></div><footer class="settings-preview-footer"><span id="settingsNote">Changes save automatically</span><div><button id="togglePreviewPauseBtn" class="btn">Pause</button><button id="copyBgConfigBtn" class="btn btn-accent">Copy config</button></div></footer></div>
    </div>
  </dialog>
  <div id="toast" class="toast" role="status"></div>
</body>
```

`[shared ...]` means the same brand/nav/settings markup is repeated in the actual HTML for each view. The actual file contains inline SVG icons for search, sort, filter, random, settings, reset, and status; these are decorative controls, not a separate icon system.

## CSS design system and important layout

The stylesheet is 1,936 lines. Most of it is small component styling, hover states, and spacing. These are the important tokens and layout contracts an interface redesign must preserve or intentionally replace:

```css
:root {
  --bg: #ffffff;
  --surface: #f7f7f7;
  --surface-2: #eeeeee;
  --border: #0000001f;
  --border-light: #00000033;
  --border-subtle: #00000012;
  --text: #111111;
  --text-secondary: #444444;
  --text-muted: #707070;
  --accent: #1d5fd6;
  --accent-dim: #1d5fd617;
  --accent-border: #1d5fd652;
  --lime: #0f7550;
  --rose: #b8294c;
  --saffron: #8f5600;
  --violet: #6a3fc0;
  --font: -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif;
  --font-mono: 'JetBrains Mono', 'Cascadia Code', 'SF Mono', Consolas, monospace;
}

:root[data-theme="dark"] { /* same semantic variables with carbon-black values */ }
*, *::before, *::after { box-sizing: border-box; }
html, body { margin: 0; background: var(--bg); color: var(--text); font: 14px/1.5 var(--font); }
:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.hidden { display: none !important; }
```

```css
/* Shared shell */
.header, .toolbar { height: 52px; display: flex; align-items: center; gap: 16px; padding: 0 28px; border-bottom: 1px solid var(--border); }
.header { position: sticky; top: 0; z-index: 100; justify-content: space-between; }
.brand-group, .controls { display: flex; align-items: center; gap: 24px; }
.btn, .icon-btn { border: 1px solid var(--border); background: var(--surface); color: var(--text-secondary); cursor: pointer; }
.btn-primary { background: var(--accent); color: #fff; border-color: var(--accent); }
.btn-accent { background: var(--accent-dim); color: var(--accent); border-color: var(--accent-border); }

/* Browser */
.browser-container { max-width: 1120px; margin: 0 auto; padding: 40px 28px 64px; }
.problem-list { border: 1px solid var(--border); border-radius: 8px; overflow: hidden; }
.list-header, .row { display: flex; align-items: center; }
.row { min-height: 68px; padding: 10px 16px; border-top: 1px solid var(--border-subtle); cursor: pointer; }
.col-title { flex: 1; min-width: 0; }
.col-meta { width: 110px; text-align: right; }
.col-difficulty { width: 120px; text-align: right; }

/* Workspace */
.workspace-shell { height: 100vh; display: flex; flex-direction: column; overflow: hidden; }
.main-workspace { flex: 1; min-height: 0; display: flex; overflow: hidden; }
.left-pane { width: 43%; min-width: 280px; display: flex; flex-direction: column; min-height: 0; }
.right-pane { flex: 1; min-width: 320px; display: flex; flex-direction: column; min-height: 0; }
.top-pane { height: 64%; min-height: 180px; display: flex; flex-direction: column; }
.bottom-pane { flex: 1; min-height: 140px; display: flex; flex-direction: column; overflow: hidden; }
.left-tab-body { flex: 1; overflow-y: auto; padding: 20px 24px 32px; }
.editor-mount, .CodeMirror { flex: 1; min-height: 0; height: auto; }
.resizer-v { width: 5px; cursor: col-resize; }
.resizer-h { height: 5px; cursor: row-resize; }

/* Learning, dialogs, welcome, settings, toast */
.learning-shell { max-width: 820px; margin: 0 auto; padding: 36px 28px 64px; }
.welcome-shell { position: relative; min-height: 100vh; display: flex; flex-direction: column; overflow-x: hidden; }
.welcome-backdrop { position: fixed; inset: 0; pointer-events: none; }
.welcome-hero { max-width: 400px; padding: 28px 32px; border: 1px solid var(--border); border-radius: 10px; background: rgba(18,18,19,.76); backdrop-filter: blur(12px); text-align: center; }
.settings-dialog { width: min(940px, calc(100vw - 32px)); height: min(620px, calc(100vh - 40px)); padding: 0; overflow: hidden; }
.settings-body { display: grid; grid-template-columns: 1fr 1fr; min-height: 0; flex: 1; }
.toast { position: fixed; bottom: 20px; left: 50%; opacity: 0; pointer-events: none; }

@media (max-width: 820px) {
  .main-workspace { flex-direction: column; overflow: visible; }
  .left-pane, .right-pane { width: 100% !important; min-width: 0; }
  .resizer-v, .resizer-h { display: none; }
  .top-pane { height: 340px !important; }
  .flow-steps, .concept-cards, .format-grid { grid-template-columns: 1fr; }
}
@media (max-width: 780px) {
  .settings-body { grid-template-columns: 1fr; grid-template-rows: 1fr 220px; }
}
```

The full stylesheet also defines difficulty/status colors, problem rows, lesson cards, playground trace rows, result fields, dropdowns, the roadmap dialog, settings sliders, and CodeMirror syntax colors. Their class names are stable and listed above.

## JavaScript state and persistence

The current app is a single stateful script. Important state:

```js
let problems = [];
const problemCache = new Map();
let problem = null;
let editor = null;

let searchQuery = '';
let currentSort = 'default';
let diffFilter = { starter: true, easy: true, medium: true, hard: true };
let statusFilter = { solved: true, unsolved: true };
let lastRunData = null;
let activeBottomCaseIdx = 0;
let activeResultCaseIdx = 0;

const explored = new Set(JSON.parse(localStorage.getItem('logits-explored') || '[]'));
const solvedSet = new Set(JSON.parse(localStorage.getItem('logits-solved') || '[]'));
const $ = (id) => document.getElementById(id);
```

Local storage keys currently used:

```text
logits-theme                  dark/light preference
logits-explored               concept IDs explored in the learning path
logits-solved                 solved problem IDs
logits-code-<problem-id>      editor contents per problem
logits-code                   legacy reverse-integer code fallback
symbols-bg                    backdrop settings and optional custom theme
```

## Boot and view switching

```js
async function boot() {
  editor = CodeMirror.fromTextArea($('codeEditor'), {
    mode: 'python', lineNumbers: true, indentUnit: 4, tabSize: 4,
    autoCloseBrackets: true, matchBrackets: true, viewportMargin: Infinity,
    extraKeys: {
      'Ctrl-Enter': () => runCheck('examples'),
      'Cmd-Enter': () => runCheck('examples'),
      Tab: cm => cm.replaceSelection('    ', 'end')
    }
  });
  editor.on('change', () => {
    if (problem) localStorage.setItem(`logits-code-${problem.id}`, editor.getValue());
  });
  bindUI();
  initResizers();
  initWelcomeBackdrop();
  initSettingsModal();
  await loadProblemList();
  // URL hash restores #problem/<id> or #problems; otherwise show welcome.
}

function showView(view) {
  for (const name of ['welcome', 'browser', 'workspace', 'learning']) {
    $(`${name}View`).classList.toggle('hidden', name !== view);
  }
  if (welcomeBg) view === 'welcome' ? welcomeBg.resume() : welcomeBg.pause();
  if (view === 'learning') renderPath();
  if (view === 'browser') renderBrowser();
}

boot();
```

Navigation is hash-based with `history.replaceState`: `#problems` opens the browser and `#problem/<id>` opens a workspace. The welcome view is the default.

## Browser data flow

```js
async function loadProblemList() {
  const data = await (await fetch('/api/problems')).json();
  problems = await Promise.all((data.problems || []).map(async item => ({
    ...item,
    ...(await ensureProblemLoaded(item.id))
  })));
  renderBrowser();
  if (problems.length) await ensureProblemLoaded(problems[0].id);
}

async function ensureProblemLoaded(id) {
  if (problemCache.has(id)) return problem = problemCache.get(id);
  const data = await (await fetch(`/api/problems/${encodeURIComponent(id)}`)).json();
  problemCache.set(id, data);
  return problem = data;
}

function getFilteredProblems() {
  return problems.filter(p => {
    const level = String(p.level || 'starter').toLowerCase();
    const solved = solvedSet.has(p.id);
    const text = `${p.title} ${p.summary || ''} ${p.level || ''}`.toLowerCase();
    return diffFilter[level] !== false
      && (solved ? statusFilter.solved : statusFilter.unsolved)
      && (!searchQuery || text.includes(searchQuery));
  }).sort(/* default, difficulty, or title order */);
}
```

`renderBrowser()` updates the solved count/progress bar, count label, empty state, and creates accessible clickable problem rows. Each row includes solved status, title/summary, estimated minutes, and a difficulty badge; Enter/Space also opens it.

## Workspace rendering and behavior

```js
async function openProblem(id, initialTab = 'problem') {
  await ensureProblemLoaded(id);
  lastRunData = null;
  activeBottomCaseIdx = 0;
  activeResultCaseIdx = 0;
  renderWorkspaceProblem();
  renderConcepts();
  renderPath();
  renderBottomCases();
  resetResultsView();

  const saved = localStorage.getItem(`logits-code-${problem.id}`);
  editor.setValue(saved && saved.trim() ? saved : problem.starter_code);
  history.replaceState(null, '', `#problem/${problem.id}`);
  showView('workspace');
  switchLeftTab(initialTab);
  requestAnimationFrame(() => editor.refresh());
}

function renderWorkspaceProblem() {
  $('toolbarTitle').textContent = problem.title;
  $('levelLabel').textContent = problem.level;
  $('problemTitle').textContent = problem.title;
  $('problemSummary').textContent = problem.summary;
  $('problemStatement').textContent = problem.statement;
  $('inputFormat').textContent = problem.input_format;
  $('outputFormat').textContent = problem.output_format;

  // The actual code creates DOM nodes with textContent for examples,
  // lesson steps, flow steps, and explanation items.
  $('examplesList').replaceChildren(...problem.examples.map(renderExample));
  $('lessonHeading').textContent = problem.lesson.heading;
  $('lessonBody').textContent = problem.lesson.body;
  $('lessonSteps').replaceChildren(...problem.lesson.steps.map(renderLessonStep));
  $('flowSteps').replaceChildren(...problem.flow.map(renderFlowStep));
  $('flowExplanation').replaceChildren(...problem.lesson.steps.map(renderExplanation));
}

function switchLeftTab(tabName) {
  document.querySelectorAll('.left-tab').forEach(btn => {
    const active = btn.dataset.tab === tabName;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-selected', String(active));
  });
  for (const name of ['problem', 'lesson', 'results']) {
    $(`tab${name[0].toUpperCase()}${name.slice(1)}`).classList.toggle('hidden', name !== tabName);
  }
}
```

The actual renderer uses `textContent` for problem content and builds result/example cards with DOM APIs. This is important: preserve the safe text insertion behavior if the content model expands.

The playground reverses a non-negative integer in the browser and renders rows containing `n`, the extracted digit, the previous result, and the new result. The roadmap dialog renders `problem.flow`, shared concept cards, and a digit-count quiz. `openConcept(id)` marks the concept explored, stores it, then opens the lesson tab.

## Running and judging code

```js
async function runCheck(mode) {
  const button = mode === 'examples' ? $('runExamples') : $('checkSolution');
  button.disabled = true;
  button.textContent = 'Running…';
  try {
    const response = await fetch('/api/check', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ problem_id: problem.id, code: editor.getValue(), mode })
    });
    const data = await response.json();
    if (!response.ok || data.error) throw new Error(data.error || 'The run could not be completed.');
    lastRunData = data;
    renderResults(data, mode);
    renderBottomCases();
    if (mode === 'all') switchLeftTab('results');
  } catch (error) {
    $('resultTitle').className = 'sub-status failed';
    $('resultTitle').textContent = 'Runner error';
    $('resultHint').textContent = error.message;
    switchLeftTab('results');
  } finally {
    button.disabled = false;
    button.textContent = mode === 'examples' ? '▶ Run Examples' : '✓ Check Solution';
  }
}
```

`renderResults()` updates the result badge, pass/fail status, case pills, expected output, actual output, stderr, and hidden-test messaging. A fully passing `mode === 'all'` run adds the problem ID to `logits-solved` and refreshes browser progress.

## Settings and background surface

`theme.js` runs before the main stylesheet to prevent theme flicker:

```js
(function () {
  const KEY = 'logits-theme';
  const apply = theme => {
    document.documentElement.setAttribute('data-theme', theme);
    document.dispatchEvent(new CustomEvent('apptheme', { detail: theme }));
  };
  const get = () => localStorage.getItem(KEY) || 'light';
  apply(get());
  window.AppTheme = {
    get,
    set(theme) { localStorage.setItem(KEY, theme); apply(theme); },
    toggle() { this.set(get() === 'light' ? 'dark' : 'light'); }
  };
})();
```

`initWelcomeBackdrop()` mounts `SymbolsBackground` on `#welcomeBackdrop`; settings mount a second paused/resumed preview on `#settingsPreviewCanvas`. The settings UI dynamically creates range inputs for:

```text
zoom, gap, spacing, grid, intensity, hover, hoverRadius, ditherSize, glitch, speed
```

Changes call `background.set(next)`, sync the controls, and save `symbols-bg`. The dialog also supports dark/light mode, built-in/custom background themes, VS Code theme JSON import, reset, pause/play preview, and copy-config.

## Server contract used by the UI

The Rust server exposes only these UI-facing routes:

```text
GET  /api/problems
     -> { problems: [{ id, title, level, estimated_minutes, ... }] }

GET  /api/problems/:id
     -> full problem JSON: summary, statement, formats, examples,
        starter_code, lesson, concepts, flow, test_cases

POST /api/check
     body: { problem_id, code, mode: "examples" | "all" }
     -> { passed, passed_count, total_count, results: [
          { label, visible, passed, input, expected, output, error }
        ] }
```

The UI is expected to run locally, and code/progress are intentionally stored in the browser's local storage. The backend execution/runtime is outside the interface handoff.

## Current UX surface to improve

- Welcome screen with animated symbol backdrop and one primary CTA.
- Problem discovery with search, sort, level/status filters, random selection, progress, and local-save indicator.
- Workspace with problem/lesson/results tabs, draggable split panes, CodeMirror editor, run/check actions, test-case console, and keyboard shortcut.
- Optional prerequisite roadmap and digit-count quiz.
- Separate learning path reusing problem concepts.
- Dark/light theme and advanced backdrop customization dialog.

When changing the UI, keep these behavior contracts working: the element IDs above, `#problems`/`#problem/<id>` hashes, `/api/*` payloads, editor local persistence, accessible tab/row keyboard behavior, responsive one-column workspace below 820px, and `textContent`-based rendering for user/content strings.
