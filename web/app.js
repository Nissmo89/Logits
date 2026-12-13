let problems = [];
let problemCache = new Map();
let problem = null;
let editor = null;
let toastTimer = null;

let searchQuery = '';
let currentSort = 'default';
let diffFilter = { starter: true, easy: true, medium: true, hard: true };
let statusFilter = { solved: true, unsolved: true };
const levelOrder = { starter: 0, easy: 1, medium: 2, hard: 3 };

let lastRunData = null;
let activeBottomCaseIdx = 0;
let activeResultCaseIdx = 0;

const explored = new Set(JSON.parse(localStorage.getItem('logits-explored') || '[]'));
const solvedSet = new Set(JSON.parse(localStorage.getItem('logits-solved') || '[]'));
if (localStorage.getItem('logits-reverse-integer-solved') === 'true') {
  solvedSet.add('reverse-integer');
  localStorage.setItem('logits-solved', JSON.stringify([...solvedSet]));
}

const $ = (id) => document.getElementById(id);

async function boot() {
  editor = CodeMirror.fromTextArea($('codeEditor'), {
    mode: 'python',
    lineNumbers: true,
    indentUnit: 4,
    tabSize: 4,
    indentWithTabs: false,
    autoCloseBrackets: true,
    matchBrackets: true,
    lineWrapping: false,
    viewportMargin: Infinity,
    extraKeys: {
      'Ctrl-Enter': () => runCheck('examples'),
      'Cmd-Enter': () => runCheck('examples'),
      Tab: (cm) => cm.replaceSelection('    ', 'end')
    }
  });

  editor.on('change', () => {
    if (!problem) return;
    localStorage.setItem(`logits-code-${problem.id}`, editor.getValue());
  });

  bindUI();
  initResizers();
  await loadProblemList();

  if (location.hash.startsWith('#problem/')) {
    const id = location.hash.slice('#problem/'.length);
    if (problems.some((p) => p.id === id)) {
      await openProblem(id);
      return;
    }
  }
  showView('browser');
}

function bindUI() {
  // Navigation
  $('brandHome').addEventListener('click', (e) => { e.preventDefault(); showView('browser'); });
  $('brandHomeLearning').addEventListener('click', (e) => { e.preventDefault(); showView('browser'); });
  $('problemsNav').addEventListener('click', () => showView('browser'));
  $('problemsNavFromLearning').addEventListener('click', () => showView('browser'));
  $('learningNav').addEventListener('click', async () => {
    if (!problem && problems.length) await ensureProblemLoaded(problems[0].id);
    showView('learning');
  });
  $('backToBrowser').addEventListener('click', () => {
    history.replaceState(null, '', '#');
    showView('browser');
  });
  $('backToProblem').addEventListener('click', () => {
    if (problems.length) openProblem(problem ? problem.id : problems[0].id);
  });

  // Theme toggles
  ['themeToggleBrowser', 'themeToggleWorkspace', 'themeToggleLearning'].forEach((id) => {
    $(id).addEventListener('click', () => window.AppTheme && window.AppTheme.toggle());
  });

  // Browser Search
  const searchInput = $('searchInput');
  const searchBox = $('searchBox');
  searchInput.addEventListener('input', () => {
    searchQuery = searchInput.value.trim().toLowerCase();
    searchBox.classList.toggle('filled', searchInput.value.length > 0);
    renderBrowser();
  });
  $('searchClear').addEventListener('click', () => {
    searchInput.value = '';
    searchQuery = '';
    searchBox.classList.remove('filled');
    renderBrowser();
    searchInput.focus();
  });

  document.addEventListener('keydown', (e) => {
    if ($('browserView').classList.contains('hidden')) return;
    if (e.key === '/' && document.activeElement !== searchInput && !['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)) {
      e.preventDefault();
      searchInput.focus();
    } else if (e.key === 'Escape' && document.activeElement === searchInput) {
      searchInput.blur();
    }
  });

  // Dropdowns (Sort & Filter)
  $('sortToggle').addEventListener('click', (e) => {
    e.stopPropagation();
    $('filterDropdown').classList.remove('open');
    $('sortDropdown').classList.toggle('open');
  });
  $('filterToggle').addEventListener('click', (e) => {
    e.stopPropagation();
    $('sortDropdown').classList.remove('open');
    $('filterDropdown').classList.toggle('open');
  });
  document.addEventListener('click', (e) => {
    if (!e.target.closest('.dropdown')) {
      $('sortDropdown').classList.remove('open');
      $('filterDropdown').classList.remove('open');
    }
  });

  document.querySelectorAll('#sortDropdown .menu-item').forEach((item) => {
    item.addEventListener('click', () => {
      document.querySelectorAll('#sortDropdown .menu-item').forEach((el) => el.classList.remove('selected'));
      item.classList.add('selected');
      currentSort = item.dataset.sort;
      $('sortToggle').classList.toggle('active', currentSort !== 'default');
      $('sortDropdown').classList.remove('open');
      renderBrowser();
    });
  });

  document.querySelectorAll('#filterDropdown input[data-diff]').forEach((cb) => {
    cb.addEventListener('change', () => {
      diffFilter[cb.dataset.diff] = cb.checked;
      updateFilterActiveState();
      renderBrowser();
    });
  });
  document.querySelectorAll('#filterDropdown input[data-status]').forEach((cb) => {
    cb.addEventListener('change', () => {
      statusFilter[cb.dataset.status] = cb.checked;
      updateFilterActiveState();
      renderBrowser();
    });
  });
  $('filterReset').addEventListener('click', () => {
    Object.keys(diffFilter).forEach((k) => { diffFilter[k] = true; });
    Object.keys(statusFilter).forEach((k) => { statusFilter[k] = true; });
    document.querySelectorAll('#filterDropdown input').forEach((cb) => { cb.checked = true; });
    updateFilterActiveState();
    renderBrowser();
  });

  $('pickOneBtn').addEventListener('click', () => {
    const filtered = getFilteredProblems();
    const pool = filtered.length ? filtered : problems;
    if (!pool.length) return;
    const pick = pool[Math.floor(Math.random() * pool.length)];
    openProblem(pick.id);
  });

  // Workspace Left Tabs
  document.querySelectorAll('.left-tab').forEach((tab) => {
    tab.addEventListener('click', () => switchLeftTab(tab.dataset.tab));
  });

  // Workspace Actions
  $('runExamples').addEventListener('click', () => runCheck('examples'));
  $('checkSolution').addEventListener('click', () => runCheck('all'));
  $('resetCode').addEventListener('click', () => {
    if (!problem) return;
    editor.setValue(problem.starter_code);
    localStorage.removeItem(`logits-code-${problem.id}`);
    showToast('Starter code restored');
  });

  // Playground & Dialog
  $('traceButton').addEventListener('click', traceNumber);
  $('resetTrace').addEventListener('click', () => {
    $('traceOutput').textContent = 'Choose a number and step through the loop.';
  });
  $('mapButton').addEventListener('click', () => $('needsDialog').showModal());
  $('closeDialog').addEventListener('click', () => $('needsDialog').close());
  $('showHow').addEventListener('click', () => {
    const isHidden = $('howPanel').classList.toggle('hidden');
    $('showHow').setAttribute('aria-expanded', String(!isHidden));
    $('showHow').textContent = isHidden ? 'Show me how it comes together ＋' : 'Hide the explanation −';
  });
  $('checkDigitAnswer').addEventListener('click', checkDigitCount);
  $('digitAnswer').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') checkDigitCount();
  });
}

function updateFilterActiveState() {
  const allDiff = Object.values(diffFilter).every(Boolean);
  const allStatus = Object.values(statusFilter).every(Boolean);
  $('filterToggle').classList.toggle('active', !(allDiff && allStatus));
}

async function loadProblemList() {
  try {
    const res = await fetch('/api/problems');
    if (!res.ok) throw new Error('Could not load problems');
    const data = await res.json();
    const list = data.problems || [];
    problems = await Promise.all(list.map(async (item) => {
      try {
        const detail = await ensureProblemLoaded(item.id);
        return { ...item, summary: detail.summary || '', estimated_minutes: detail.estimated_minutes || 8 };
      } catch {
        return item;
      }
    }));
    renderBrowser();
    if (problems.length) {
      await ensureProblemLoaded(problems[0].id);
      renderPath();
    }
  } catch (err) {
    $('problemRows').innerHTML = `<div class="empty-state"><div class="empty-state-title">Could not load problems</div><div class="empty-state-desc">${err.message}</div></div>`;
  }
}

async function ensureProblemLoaded(id) {
  if (problemCache.has(id)) {
    const cached = problemCache.get(id);
    problem = cached;
    return cached;
  }
  const res = await fetch(`/api/problems/${encodeURIComponent(id)}`);
  if (!res.ok) throw new Error(`Could not load problem '${id}'.`);
  const loaded = await res.json();
  problemCache.set(id, loaded);
  problem = loaded;
  return loaded;
}

function getFilteredProblems() {
  return problems
    .filter((p) => {
      const lvl = String(p.level || 'starter').toLowerCase();
      if (diffFilter[lvl] === false) return false;
      const isSolved = solvedSet.has(p.id);
      if (isSolved && !statusFilter.solved) return false;
      if (!isSolved && !statusFilter.unsolved) return false;
      if (searchQuery) {
        const hay = `${p.title} ${p.summary || ''} ${p.level || ''}`.toLowerCase();
        if (!hay.includes(searchQuery)) return false;
      }
      return true;
    })
    .sort((a, b) => {
      if (currentSort === 'title-asc') return a.title.localeCompare(b.title);
      if (currentSort === 'title-desc') return b.title.localeCompare(a.title);
      if (currentSort === 'diff-asc') return (levelOrder[(a.level || '').toLowerCase()] ?? 9) - (levelOrder[(b.level || '').toLowerCase()] ?? 9);
      if (currentSort === 'diff-desc') return (levelOrder[(b.level || '').toLowerCase()] ?? 9) - (levelOrder[(a.level || '').toLowerCase()] ?? 9);
      return 0;
    });
}

function renderBrowser() {
  const total = problems.length;
  const solvedCount = problems.filter((p) => solvedSet.has(p.id)).length;
  $('statsText').textContent = `${solvedCount} / ${total} Solved`;
  $('progressFill').style.width = total ? `${Math.round((solvedCount / total) * 100)}%` : '0%';

  const filtered = getFilteredProblems();
  $('problemsCount').textContent = `${filtered.length} ${filtered.length === 1 ? 'problem' : 'problems'}`;

  const rowsContainer = $('problemRows');
  if (!filtered.length) {
    $('listHeader').style.display = 'none';
    rowsContainer.innerHTML = `
      <div class="empty-state">
        <div class="empty-state-title">No matching problems</div>
        <div class="empty-state-desc">Try clearing your search or adjusting the level and status filters.</div>
        <button type="button" class="btn btn-accent" id="clearAllFiltersBtn">Clear filters</button>
      </div>`;
    const btn = $('clearAllFiltersBtn');
    if (btn) btn.addEventListener('click', () => {
      $('searchClear').click();
      $('filterReset').click();
    });
    return;
  }

  $('listHeader').style.display = 'flex';
  rowsContainer.replaceChildren(...filtered.map((p) => {
    const row = document.createElement('div');
    row.className = 'row';
    row.tabIndex = 0;
    row.setAttribute('role', 'button');
    const isSolved = solvedSet.has(p.id);
    const lvl = String(p.level || 'Starter');
    const lvlClass = `diff-${lvl.toLowerCase()}`;

    const colStatus = document.createElement('div');
    colStatus.className = 'col-status';
    colStatus.innerHTML = isSolved
      ? '<span class="status-icon solved" title="Solved"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" width="16" height="16"><polyline points="20 6 9 17 4 12"/></svg></span>'
      : '<span class="status-icon unsolved" title="Unsolved"></span>';

    const colTitle = document.createElement('div');
    colTitle.className = 'col-title';
    const titleSpan = document.createElement('span');
    titleSpan.className = 'row-title-text';
    titleSpan.textContent = p.title;
    const summarySpan = document.createElement('span');
    summarySpan.className = 'row-summary-text';
    summarySpan.textContent = p.summary || '';
    colTitle.append(titleSpan, summarySpan);

    const colMeta = document.createElement('div');
    colMeta.className = 'col-meta';
    colMeta.textContent = p.estimated_minutes ? `~${p.estimated_minutes} min` : '';

    const colDiff = document.createElement('div');
    colDiff.className = 'col-difficulty';
    const badge = document.createElement('span');
    badge.className = `difficulty-badge ${lvlClass}`;
    badge.textContent = lvl;
    colDiff.append(badge);

    row.append(colStatus, colTitle, colMeta, colDiff);
    row.addEventListener('click', () => openProblem(p.id));
    row.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openProblem(p.id);
      }
    });
    return row;
  }));
}

async function openProblem(id, initialTab = 'problem') {
  try {
    await ensureProblemLoaded(id);
    lastRunData = null;
    activeBottomCaseIdx = 0;
    activeResultCaseIdx = 0;

    renderWorkspaceProblem();
    renderConcepts();
    renderPath();
    renderBottomCases();
    resetResultsView();

    const saved = localStorage.getItem(`logits-code-${problem.id}`) ?? (problem.id === 'reverse-integer' ? localStorage.getItem('logits-code') : null);
    editor.setValue(saved && saved.trim() ? saved : problem.starter_code);

    history.replaceState(null, '', `#problem/${problem.id}`);
    showView('workspace');
    switchLeftTab(initialTab);
    requestAnimationFrame(() => editor.refresh());
  } catch (err) {
    showToast(err.message);
  }
}

function renderWorkspaceProblem() {
  const lvl = String(problem.level || 'Starter');
  $('toolbarTitle').textContent = problem.title;
  $('levelLabel').textContent = lvl;
  $('levelLabel').className = `difficulty-badge diff-${lvl.toLowerCase()}`;

  $('problemTitle').textContent = problem.title;
  $('problemSummary').textContent = problem.summary;
  $('problemStatement').textContent = problem.statement;
  $('inputFormat').textContent = problem.input_format;
  $('outputFormat').textContent = problem.output_format;

  $('examplesList').replaceChildren(...problem.examples.map((ex, idx) => {
    const card = document.createElement('div');
    card.className = 'example-card';
    const label = document.createElement('div');
    label.className = 'example-card-label';
    label.textContent = `Example ${idx + 1}`;
    const values = document.createElement('div');
    values.className = 'example-values';
    const inp = document.createElement('span');
    inp.textContent = ex.input;
    const arr = document.createElement('span');
    arr.className = 'example-arrow';
    arr.textContent = '→';
    const out = document.createElement('span');
    out.textContent = ex.output;
    values.append(inp, arr, out);
    card.append(label, values);
    return card;
  }));

  $('lessonHeading').textContent = problem.lesson.heading;
  $('lessonBody').textContent = problem.lesson.body;
  $('lessonSteps').replaceChildren(...problem.lesson.steps.map((step) => {
    const row = document.createElement('div');
    row.className = 'lesson-step';
    const label = document.createElement('strong');
    label.textContent = step.label;
    const code = document.createElement('code');
    code.textContent = step.code;
    const detail = document.createElement('span');
    detail.className = 'step-detail';
    detail.textContent = step.detail;
    row.append(label, code, detail);
    return row;
  }));

  $('flowSteps').replaceChildren(...problem.flow.map((step, index) => {
    const node = document.createElement('div');
    node.className = 'flow-step';
    const title = document.createElement('b');
    title.textContent = step;
    const number = document.createElement('span');
    number.textContent = `STEP 0${index + 1}`;
    node.append(title, number);
    return node;
  }));

  $('flowExplanation').replaceChildren(...problem.lesson.steps.map((step) => {
    const item = document.createElement('li');
    item.textContent = `${step.detail} (${step.code})`;
    return item;
  }));
}

function renderBottomCases() {
  const examples = problem.examples || [];
  const runResults = lastRunData ? lastRunData.results.filter((r) => r.visible) : [];
  const count = Math.max(examples.length, runResults.length);

  $('bottomStatus').textContent = lastRunData
    ? `${lastRunData.passed_count} / ${lastRunData.total_count} passed`
    : `${examples.length} examples`;

  const bar = $('bottomCaseBar');
  bar.replaceChildren(...Array.from({ length: count }, (_, i) => {
    const pill = document.createElement('button');
    pill.type = 'button';
    const run = runResults[i];
    const stateClass = run ? (run.passed ? 'passed' : 'failed') : '';
    pill.className = `case-pill ${stateClass} ${i === activeBottomCaseIdx ? 'active' : ''}`.trim();
    pill.textContent = run ? `${run.label} ${run.passed ? '✓' : '!'}` : `Example ${i + 1}`;
    pill.addEventListener('click', () => {
      activeBottomCaseIdx = i;
      renderBottomCases();
    });
    return pill;
  }));

  const ex = examples[activeBottomCaseIdx];
  const run = runResults[activeBottomCaseIdx];
  const content = $('bottomCaseContent');
  content.innerHTML = '';

  const addField = (title, value, extraClass = '') => {
    const wrap = document.createElement('div');
    wrap.className = 'case-field';
    const t = document.createElement('div');
    t.className = 'case-field-title';
    t.textContent = title;
    const v = document.createElement('div');
    v.className = `case-field-val ${extraClass}`.trim();
    v.textContent = value;
    wrap.append(t, v);
    content.append(wrap);
  };

  if (ex) addField('Input', String(ex.input).trim());
  const expectedText = run ? String(run.expected ?? '').trim() : (ex ? String(ex.output).trim() : '');
  addField('Expected Output', expectedText || '(empty)', 'val-expected');

  if (run) {
    const actualText = String(run.output ?? '').trim() || '(empty output)';
    addField('Your Output', actualText, run.passed ? 'val-actual-pass' : 'val-actual-fail');
    if (run.error && run.error.trim()) {
      addField('Error / Stderr', run.error.trim(), 'val-actual-fail');
    }
  }
}

function resetResultsView() {
  $('resultsTabBadge').classList.add('hidden');
  $('resultTitle').className = 'sub-status';
  $('resultTitle').textContent = 'Ready when you are';
  $('resultCount').textContent = 'No runs yet';
  $('resultHint').textContent = 'Run examples or check your solution to see detailed feedback.';
  $('resultsCaseGrid').innerHTML = '';
  $('resultsDetailBox').innerHTML = '';
}

function renderConcepts() {
  $('conceptCards').replaceChildren(...problem.concepts.map((concept) => {
    const card = document.createElement('article');
    card.className = 'concept-card';
    const title = document.createElement('h3');
    title.textContent = concept.title;
    const body = document.createElement('p');
    body.textContent = concept.summary;
    const action = document.createElement('button');
    action.type = 'button';
    action.className = 'btn';
    action.textContent = 'Open this idea →';
    action.addEventListener('click', () => openConcept(concept.id));
    card.append(title, body, action);
    return card;
  }));
}

function renderPath() {
  if (!problem) return;
  $('topicCards').replaceChildren(...problem.concepts.map((concept, index) => {
    const card = document.createElement('article');
    card.className = 'topic-card';
    const number = document.createElement('span');
    number.className = 'topic-num';
    number.textContent = `0${index + 1}`;
    const copy = document.createElement('div');
    copy.className = 'topic-copy';
    const title = document.createElement('h3');
    title.textContent = concept.title;
    const summary = document.createElement('p');
    summary.textContent = concept.summary;
    copy.append(title, summary);
    const action = document.createElement('button');
    action.type = 'button';
    action.className = 'btn btn-accent';
    action.textContent = explored.has(concept.id) ? 'Review idea ✓' : 'Explore idea ↗';
    action.addEventListener('click', () => openConcept(concept.id));
    card.append(number, copy, action);
    return card;
  }));
  const count = problem.concepts.filter((c) => explored.has(c.id)).length;
  $('topicCount').textContent = `FOUNDATIONS · ${problem.concepts.length} TOPICS`;
  document.querySelector('.path-progress').textContent = `${count} of ${problem.concepts.length} explored`;
}

async function openConcept(id) {
  if (!problem) return;
  const concept = problem.concepts.find((item) => item.id === id);
  if (!concept) return;
  explored.add(id);
  localStorage.setItem('logits-explored', JSON.stringify([...explored]));
  renderPath();
  $('needsDialog').close();

  await openProblem(problem.id, 'lesson');
  $('lessonHeading').textContent = concept.title;
  $('lessonBody').textContent = `${concept.summary} Try the playground below, then use this idea in the problem.`;
  $('lessonSteps').innerHTML = '';
  const row = document.createElement('div');
  row.className = 'lesson-step';
  const label = document.createElement('strong');
  label.textContent = 'TRY IT';
  const code = document.createElement('code');
  code.textContent = id === 'last-digit' ? '123 % 10 = 3' : id === 'remove-last-digit' ? '123 // 10 = 12' : id === 'repeat-with-loop' ? 'while n != 0:' : 'if n > 0: int(log10(n)) + 1';
  const detail = document.createElement('span');
  detail.className = 'step-detail';
  detail.textContent = 'Change the input in the playground to see how this behaves.';
  row.append(label, code, detail);
  $('lessonSteps').append(row);
}

function checkDigitCount() {
  const input = $('digitAnswer');
  const feedback = $('digitFeedback');
  if (Number(input.value) === 4) {
    feedback.textContent = '✓ That’s right: 5072 has four digits. The highest place is 10³.';
    feedback.className = 'quiz-feedback pass';
    explored.add('digit-count');
    localStorage.setItem('logits-explored', JSON.stringify([...explored]));
    renderPath();
  } else {
    feedback.textContent = '! Not quite. Count the places from right to left: ones, tens, hundreds…';
    feedback.className = 'quiz-feedback fail';
  }
}

function traceNumber() {
  const value = Number($('playNumber').value);
  if (!Number.isSafeInteger(value) || value < 0) {
    $('traceOutput').textContent = 'Enter a non-negative whole number.';
    return;
  }
  if (value > 999999) {
    $('traceOutput').textContent = 'Try a number with six digits or fewer.';
    return;
  }
  let n = value;
  let reverse = 0;
  const rows = [];
  while (n !== 0) {
    const digit = n % 10;
    const previous = reverse;
    reverse = reverse * 10 + digit;
    rows.push({ before: n, digit, previous, after: reverse });
    n = Math.floor(n / 10);
  }
  if (rows.length === 0) rows.push({ before: 0, digit: 0, previous: 0, after: 0 });
  const table = document.createElement('div');
  rows.forEach((row, index) => {
    const line = document.createElement('div');
    line.className = 'trace-row';
    const step = document.createElement('strong');
    step.textContent = `${index + 1}`;
    const current = document.createElement('span');
    current.textContent = `n = ${row.before}`;
    const digit = document.createElement('span');
    digit.textContent = `digit = ${row.digit}`;
    const result = document.createElement('span');
    result.className = 'trace-result';
    result.textContent = `${row.previous}×10 + ${row.digit} = ${row.after}`;
    line.append(step, current, digit, result);
    table.append(line);
  });
  const summary = document.createElement('div');
  summary.style.marginTop = '8px';
  summary.className = 'trace-result';
  summary.textContent = `Result: ${reverse}`;
  table.append(summary);
  $('traceOutput').replaceChildren(table);
}

async function runCheck(mode) {
  if (!problem) return;
  const button = mode === 'examples' ? $('runExamples') : $('checkSolution');
  const previous = button.textContent;
  button.disabled = true;
  button.textContent = 'Running…';

  $('resultTitle').className = 'sub-status running';
  $('resultTitle').textContent = mode === 'examples' ? 'Running examples…' : 'Checking solution…';
  $('resultCount').textContent = 'WASI sandbox';

  try {
    const response = await fetch('/api/check', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ problem_id: problem.id, code: editor.getValue(), mode })
    });
    const data = await response.json();
    if (!response.ok || data.error) throw new Error(data.error || 'The run could not be completed.');

    lastRunData = data;
    activeResultCaseIdx = 0;
    renderResults(data, mode);
    renderBottomCases();
    if (mode === 'all') switchLeftTab('results');
  } catch (error) {
    $('resultTitle').className = 'sub-status failed';
    $('resultTitle').textContent = 'Runner error';
    $('resultCount').textContent = 'Setup needed';
    $('resultHint').textContent = error.message;
    switchLeftTab('results');
  } finally {
    button.disabled = false;
    button.textContent = previous;
  }
}

function renderResults(data, mode) {
  const badge = $('resultsTabBadge');
  badge.classList.remove('hidden', 'pass', 'fail');
  badge.classList.add(data.passed ? 'pass' : 'fail');
  badge.textContent = `${data.passed_count}/${data.total_count}`;

  $('resultTitle').className = `sub-status ${data.passed ? 'passed' : 'failed'}`;
  $('resultTitle').textContent = data.passed
    ? (mode === 'examples' ? 'Examples Passed ✓' : 'Accepted ✓')
    : 'Needs a look !';
  $('resultCount').textContent = `${data.passed_count} / ${data.total_count} passed`;
  $('resultHint').textContent = data.passed
    ? 'Nice work. All checked cases matched expected output.'
    : 'Select a test case below to inspect expected vs your output.';

  const grid = $('resultsCaseGrid');
  grid.replaceChildren(...data.results.map((res, idx) => {
    const pill = document.createElement('button');
    pill.type = 'button';
    pill.className = `case-pill ${res.passed ? 'passed' : 'failed'} ${idx === activeResultCaseIdx ? 'active' : ''}`;
    pill.textContent = `${res.label} ${res.passed ? '✓' : '!'}`;
    pill.addEventListener('click', () => {
      activeResultCaseIdx = idx;
      renderResults(data, mode);
    });
    return pill;
  }));

  const selected = data.results[activeResultCaseIdx];
  const detailBox = $('resultsDetailBox');
  detailBox.innerHTML = '';
  if (selected) {
    const addField = (title, value, cls = '') => {
      const wrap = document.createElement('div');
      wrap.className = 'case-field';
      const t = document.createElement('div');
      t.className = 'case-field-title';
      t.textContent = title;
      const v = document.createElement('div');
      v.className = `case-field-val ${cls}`.trim();
      v.textContent = value;
      wrap.append(t, v);
      detailBox.append(wrap);
    };

    if (!selected.visible) {
      addField('Hidden Test', selected.passed ? 'Passed ✓' : 'A hidden test case produced a different result.', selected.passed ? 'val-actual-pass' : 'val-actual-fail');
    } else {
      addField('Input', String(selected.input).trim());
      addField('Expected Output', String(selected.expected ?? '').trim() || '(empty)', 'val-expected');
      addField('Your Output', String(selected.output ?? '').trim() || '(empty output)', selected.passed ? 'val-actual-pass' : 'val-actual-fail');
      if (selected.error && selected.error.trim()) {
        addField('Error / Stderr', selected.error.trim(), 'val-actual-fail');
      }
    }
  }

  if (data.passed && mode === 'all') {
    solvedSet.add(problem.id);
    localStorage.setItem('logits-solved', JSON.stringify([...solvedSet]));
    renderBrowser();
    showToast('Accepted — progress saved on this device.');
  }
}

function switchLeftTab(tabName) {
  document.querySelectorAll('.left-tab').forEach((btn) => {
    const active = btn.dataset.tab === tabName;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-selected', String(active));
  });
  $('tabProblem').classList.toggle('hidden', tabName !== 'problem');
  $('tabLesson').classList.toggle('hidden', tabName !== 'lesson');
  $('tabResults').classList.toggle('hidden', tabName !== 'results');
}

function showView(view) {
  $('browserView').classList.toggle('hidden', view !== 'browser');
  $('workspaceView').classList.toggle('hidden', view !== 'workspace');
  $('learningView').classList.toggle('hidden', view !== 'learning');
  if (view === 'learning') renderPath();
  if (view === 'browser') renderBrowser();
}

function initResizers() {
  const resizerV = $('resizerV');
  const leftPane = $('leftPane');
  const mainWs = $('mainWorkspace');
  let draggingV = false;

  resizerV.addEventListener('mousedown', (e) => {
    e.preventDefault();
    draggingV = true;
    resizerV.classList.add('active');
  });

  const resizerH = $('resizerH');
  const topPane = $('topPane');
  const rightPane = $('rightPane');
  let draggingH = false;

  resizerH.addEventListener('mousedown', (e) => {
    e.preventDefault();
    draggingH = true;
    resizerH.classList.add('active');
  });

  document.addEventListener('mousemove', (e) => {
    if (draggingV) {
      const rect = mainWs.getBoundingClientRect();
      const pct = Math.min(70, Math.max(25, ((e.clientX - rect.left) / rect.width) * 100));
      leftPane.style.width = `${pct}%`;
      editor.refresh();
    }
    if (draggingH) {
      const rect = rightPane.getBoundingClientRect();
      const pct = Math.min(80, Math.max(25, ((e.clientY - rect.top) / rect.height) * 100));
      topPane.style.height = `${pct}%`;
      editor.refresh();
    }
  });

  document.addEventListener('mouseup', () => {
    if (draggingV) { draggingV = false; resizerV.classList.remove('active'); }
    if (draggingH) { draggingH = false; resizerH.classList.remove('active'); }
  });
}

function showToast(message) {
  const toast = $('toast');
  toast.textContent = message;
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), 2600);
}

boot();
