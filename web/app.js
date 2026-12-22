let problems = [];
let problemCache = new Map();
let problem = null;
let editor = null;
let toastTimer = null;
let welcomeBg = null;
let bgCustomTheme = null;
let traceState = null;
let traceTimer = null;

const BG_STORAGE_KEY = 'symbols-bg';
const BG_SAVED_KEYS = ['theme', 'highlight', 'zoom', 'gap', 'spacing', 'grid', 'intensity', 'hover', 'hoverRadius', 'ditherSize', 'glitch', 'speed'];
const BG_SLIDERS = [
  ['zoom', 'Zoom', 0.35, 3, 0.05],
  ['gap', 'Tile gap', 0, 1, 0.05],
  ['spacing', 'Cell gap', 0, 1, 0.05],
  ['grid', 'Grid', 0, 1, 0.05],
  ['intensity', 'Brightness', 0.15, 1, 0.05],
  ['hover', 'Hover dither', 0, 1, 0.05],
  ['hoverRadius', 'Hover size', 60, 360, 10],
  ['ditherSize', 'Dither pixel', 2, 12, 1],
  ['glitch', 'Glitch', 0, 1, 0.05],
  ['speed', 'Speed', 0, 3, 0.1]
];

let searchQuery = '';
let currentSort = 'default';
let diffFilter = { starter: true, easy: true, medium: true, hard: true };
let statusFilter = { solved: true, unsolved: true };
const levelOrder = { starter: 0, easy: 1, medium: 2, hard: 3 };

let lastRunData = null;
let activeBottomCaseIdx = 0;
let activeResultCaseIdx = 0;
let draftSaveTimer = null;
let suppressDraftSave = false;

const explored = new Set(JSON.parse(localStorage.getItem('logits-explored') || '[]'));
const solvedSet = new Set(JSON.parse(localStorage.getItem('logits-solved') || '[]'));
if (localStorage.getItem('logits-reverse-integer-solved') === 'true') {
  solvedSet.add('reverse-integer');
  localStorage.setItem('logits-solved', JSON.stringify([...solvedSet]));
}

function cacheProgressLocally() {
  try {
    localStorage.setItem('logits-solved', JSON.stringify([...solvedSet]));
    localStorage.setItem('logits-explored', JSON.stringify([...explored]));
  } catch {}
}

async function syncProgressFromServer() {
  const localSolved = [...solvedSet];
  const localExplored = [...explored];
  try {
    const res = await fetch('/api/progress', { cache: 'no-store' });
    if (!res.ok) return;
    const data = await res.json();
    const serverSolved = Array.isArray(data.solved) ? data.solved : [];
    const serverExplored = Array.isArray(data.explored) ? data.explored : [];
    serverSolved.forEach((id) => solvedSet.add(id));
    serverExplored.forEach((id) => explored.add(id));
    cacheProgressLocally();

    const serverSolvedSet = new Set(serverSolved);
    const serverExploredSet = new Set(serverExplored);
    const missingSolved = localSolved.filter((id) => !serverSolvedSet.has(id));
    const missingExplored = localExplored.filter((id) => !serverExploredSet.has(id));
    if (missingSolved.length || missingExplored.length) {
      await pushProgressPatch({ solved: missingSolved, explored: missingExplored });
    }
  } catch {}
}

async function pushProgressPatch(patch) {
  try {
    const res = await fetch('/api/progress', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch)
    });
    if (!res.ok) return;
    const data = await res.json();
    if (Array.isArray(data.solved)) data.solved.forEach((id) => solvedSet.add(id));
    if (Array.isArray(data.explored)) data.explored.forEach((id) => explored.add(id));
    cacheProgressLocally();
  } catch {}
}

function setEditorValueSilently(value) {
  if (!editor) return;
  suppressDraftSave = true;
  try {
    editor.setValue(value);
  } finally {
    suppressDraftSave = false;
  }
}

function cancelPendingDraftSave() {
  if (draftSaveTimer) {
    clearTimeout(draftSaveTimer);
    draftSaveTimer = null;
  }
}

async function loadSavedSolution(id) {
  const localDraft = localStorage.getItem(`logits-code-${id}`) ?? (id === 'reverse-integer' ? localStorage.getItem('logits-code') : null);
  try {
    const res = await fetch(`/api/solutions/${encodeURIComponent(id)}`, { cache: 'no-store' });
    if (res.ok) {
      const data = await res.json();
      if (typeof data.code === 'string' && data.code.trim()) {
        localStorage.setItem(`logits-code-${id}`, data.code);
        return data.code;
      }
      if (localDraft && localDraft.trim()) {
        saveSolutionToServer(id, localDraft);
        return localDraft;
      }
      return null;
    }
  } catch {}
  return localDraft;
}

function saveSolutionToServer(id, code) {
  fetch(`/api/solutions/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code })
  }).catch(() => {});
}

function deleteSolutionFromServer(id) {
  fetch(`/api/solutions/${encodeURIComponent(id)}`, { method: 'DELETE' }).catch(() => {});
}

const $ = (id) => document.getElementById(id);

const PAGE = document.body.dataset.page || 'welcome';

function goTo(page, id = null, tab = 'problem') {
  const files = { welcome: '/', browser: '/problems.html', workspace: '/workspace.html', learning: '/learning.html' };
  const target = files[page] || '/';
  const hash = id ? '#problem/' + encodeURIComponent(id) + (tab === 'lesson' ? '?tab=lesson' : '') : '';
  window.location.href = target + hash;
}

function bind(id, event, handler) {
  const element = $(id);
  if (element) element.addEventListener(event, handler);
  return element;
}

function configureEditor() {
  if (!$('codeEditor') || typeof CodeMirror === 'undefined') return;
  editor = CodeMirror.fromTextArea($('codeEditor'), {
    mode: 'python', lineNumbers: true, indentUnit: 4, tabSize: 4, indentWithTabs: false,
    autoCloseBrackets: true, matchBrackets: true, lineWrapping: false, viewportMargin: Infinity,
    extraKeys: {
      'Ctrl-Enter': () => runCheck('examples'),
      'Cmd-Enter': () => runCheck('examples'),
      Tab: (cm) => cm.replaceSelection('    ', 'end')
    }
  });
  editor.on('change', () => {
    if (!problem || suppressDraftSave) return;
    const targetId = problem.id;
    const code = editor.getValue();
    localStorage.setItem('logits-code-' + targetId, code);
    cancelPendingDraftSave();
    draftSaveTimer = setTimeout(() => {
      draftSaveTimer = null;
      saveSolutionToServer(targetId, code);
    }, 450);
  });
}

async function boot() {
  if (PAGE === 'welcome') {
    initWelcomeBackdrop();
    initSettingsModal();
    bindUI();
    return;
  }
  configureEditor();
  bindUI();
  if ($('resizerV') && $('resizerH')) initResizers();
  await Promise.all([loadProblemList(), syncProgressFromServer()]);
  if (PAGE === 'workspace') {
    const raw = location.hash.startsWith('#problem/') ? location.hash.slice('#problem/'.length) : '';
    const parts = raw.split('?');
    const id = parts[0];
    const initialTab = (parts[1] || '').includes('tab=lesson') ? 'lesson' : 'problem';
    await openProblem(id && problems.some((item) => item.id === id) ? id : problems[0]?.id, initialTab);
  } else if (PAGE === 'learning') {
    if (problems.length) await ensureProblemLoaded(problems[0].id);
    renderPath();
  } else {
    renderBrowser();
  }
}

function bindUI() {
  bind('welcomeBrand', 'click', (e) => { e.preventDefault(); goTo('welcome'); });
  bind('brandHome', 'click', (e) => { e.preventDefault(); goTo('welcome'); });
  bind('brandHomeLearning', 'click', (e) => { e.preventDefault(); goTo('welcome'); });
  bind('enterBrowserBtn', 'click', () => goTo('browser'));
  bind('welcomeNavProblems', 'click', () => goTo('browser'));
  bind('welcomeNavLearning', 'click', () => goTo('learning'));
  bind('problemsNav', 'click', () => goTo('browser'));
  bind('problemsNavFromLearning', 'click', () => goTo('browser'));
  bind('learningNav', 'click', () => goTo('learning'));
  bind('backToBrowser', 'click', () => goTo('browser'));
  bind('backToProblem', 'click', () => goTo('workspace', problem?.id || problems[0]?.id));
  for (const id of ['openSettingsWelcome', 'openSettingsBrowser', 'openSettingsWorkspace', 'openSettingsLearning']) bind(id, 'click', openSettings);
  for (const id of ['themeToggleBrowser', 'themeToggleWorkspace', 'themeToggleLearning']) {
    bind(id, 'click', () => window.AppTheme && window.AppTheme.toggle());
  }
  if ($('settingsDialog')) {
    document.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === ',') { e.preventDefault(); openSettings(); }
    });
  }

  const searchInput = $('searchInput');
  if (searchInput) {
    const searchBox = $('searchBox');
    bind('searchInput', 'input', () => {
      searchQuery = searchInput.value.trim().toLowerCase();
      searchBox?.classList.toggle('filled', searchInput.value.length > 0);
      renderBrowser();
    });
    bind('searchClear', 'click', () => {
      searchInput.value = ''; searchQuery = ''; searchBox?.classList.remove('filled'); renderBrowser(); searchInput.focus();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === '/' && document.activeElement !== searchInput && !['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)) {
        e.preventDefault(); searchInput.focus();
      } else if (e.key === 'Escape' && document.activeElement === searchInput) searchInput.blur();
    });
  }

  const sortToggle = $('sortToggle');
  const filterToggle = $('filterToggle');
  if (sortToggle && filterToggle) {
    bind('sortToggle', 'click', (e) => {
      e.stopPropagation(); $('filterDropdown').classList.remove('open'); filterToggle.setAttribute('aria-expanded', 'false');
      $('sortDropdown').classList.toggle('open'); sortToggle.setAttribute('aria-expanded', String($('sortDropdown').classList.contains('open')));
    });
    bind('filterToggle', 'click', (e) => {
      e.stopPropagation(); $('sortDropdown').classList.remove('open'); sortToggle.setAttribute('aria-expanded', 'false');
      $('filterDropdown').classList.toggle('open'); filterToggle.setAttribute('aria-expanded', String($('filterDropdown').classList.contains('open')));
    });
    document.addEventListener('click', (e) => {
      if (!e.target.closest('.dropdown')) {
        $('sortDropdown').classList.remove('open'); $('filterDropdown').classList.remove('open');
        sortToggle.setAttribute('aria-expanded', 'false'); filterToggle.setAttribute('aria-expanded', 'false');
      }
    });
    document.querySelectorAll('#sortDropdown .menu-item').forEach((item) => {
      item.addEventListener('click', () => {
        document.querySelectorAll('#sortDropdown .menu-item').forEach((el) => el.classList.remove('selected'));
        item.classList.add('selected'); currentSort = item.dataset.sort; sortToggle.classList.toggle('active', currentSort !== 'default');
        $('sortDropdown').classList.remove('open'); sortToggle.setAttribute('aria-expanded', 'false'); renderBrowser();
      });
    });
    document.querySelectorAll('#filterDropdown input[data-diff]').forEach((cb) => cb.addEventListener('change', () => {
      diffFilter[cb.dataset.diff] = cb.checked; updateFilterActiveState(); renderBrowser();
    }));
    document.querySelectorAll('#filterDropdown input[data-status]').forEach((cb) => cb.addEventListener('change', () => {
      statusFilter[cb.dataset.status] = cb.checked; updateFilterActiveState(); renderBrowser();
    }));
    bind('filterReset', 'click', () => {
      Object.keys(diffFilter).forEach((k) => { diffFilter[k] = true; }); Object.keys(statusFilter).forEach((k) => { statusFilter[k] = true; });
      document.querySelectorAll('#filterDropdown input').forEach((cb) => { cb.checked = true; }); updateFilterActiveState(); renderBrowser();
    });
    bind('pickOneBtn', 'click', () => {
      const filtered = getFilteredProblems(); const pool = filtered.length ? filtered : problems;
      if (pool.length) openProblem(pool[Math.floor(Math.random() * pool.length)].id);
    });
  }

  document.querySelectorAll('.left-tab').forEach((tab) => tab.addEventListener('click', () => switchLeftTab(tab.dataset.tab)));
  bind('runExamples', 'click', () => runCheck('examples'));
  bind('checkSolution', 'click', () => runCheck('all'));
  bind('resetCode', 'click', () => {
    if (!problem || !editor) return;
    cancelPendingDraftSave();
    setEditorValueSilently(problem.starter_code);
    localStorage.removeItem('logits-code-' + problem.id);
    deleteSolutionFromServer(problem.id);
    showToast('Starter code restored');
  });
  bind('traceButton', 'click', traceNumber);
  bind('traceBack', 'click', () => stepTrace(-1));
  bind('traceNext', 'click', () => stepTrace(1));
  bind('tracePlay', 'click', toggleTracePlay);
  bind('resetTrace', 'click', () => { stopTracePlay(); traceState = null; $('traceOutput').textContent = 'Choose a number and step through the loop.'; syncTraceControls(); });
  bind('mapButton', 'click', () => $('needsDialog')?.showModal());
  bind('closeDialog', 'click', () => $('needsDialog')?.close());
  bind('openDataSyncBtn', 'click', () => {
    refreshFeedStatus();
    $('dataSyncDialog')?.showModal();
  });
  bind('closeDataSyncBtn', 'click', () => $('dataSyncDialog')?.close());
  bind('checkContentUpdatesBtn', 'click', checkContentUpdates);
  bind('showHow', 'click', () => {
    const isHidden = $('howPanel').classList.toggle('hidden'); $('showHow').setAttribute('aria-expanded', String(!isHidden));
    $('showHow').textContent = isHidden ? 'Show me how it comes together' : 'Hide the explanation';
  });
  bind('checkDigitAnswer', 'click', checkDigitCount);
  bind('digitAnswer', 'keydown', (e) => { if (e.key === 'Enter') checkDigitCount(); });
}
function formatCheckedTime(epochSecs) {
  if (!epochSecs) return 'Never';
  try {
    return new Date(epochSecs * 1000).toLocaleString();
  } catch {
    return 'Unknown';
  }
}

async function refreshFeedStatus() {
  const versionEl = $('feedVersionText');
  const cachedEl = $('feedCachedText');
  const checkedEl = $('feedCheckedText');
  const urlEl = $('feedUrlText');
  const msgEl = $('feedStatusMsg');
  if (!versionEl) return;
  try {
    const res = await fetch('/api/content/status', { cache: 'no-store' });
    if (!res.ok) return;
    const data = await res.json();
    versionEl.textContent = data.local_version ? `v${data.local_version}` : 'Bundled';
    cachedEl.textContent = String(data.cached_problem_count ?? 0);
    checkedEl.textContent = formatCheckedTime(data.last_checked_at);
    urlEl.textContent = data.feed_url ? `Feed: ${data.feed_url}` : '';
    if (data.last_error) {
      msgEl.className = 'sync-status err';
      msgEl.textContent = data.last_error;
    } else if (data.last_checked_at) {
      msgEl.className = 'sync-status ok';
      msgEl.textContent = 'Up to date';
    } else {
      msgEl.className = 'sync-status';
      msgEl.textContent = '';
    }
  } catch {}
}

async function checkContentUpdates() {
  const btn = $('checkContentUpdatesBtn');
  const msgEl = $('feedStatusMsg');
  if (!btn || !msgEl) return;
  btn.disabled = true;
  btn.textContent = 'Checking…';
  msgEl.className = 'sync-status';
  msgEl.textContent = 'Checking feed…';
  try {
    const res = await fetch('/api/content/sync', { method: 'POST' });
    const data = await res.json();
    if (data.updated_count > 0) {
      problemCache.clear();
      await loadProblemList();
      renderBrowser();
    }
    await refreshFeedStatus();
    if (data.ok) {
      msgEl.className = 'sync-status ok';
      msgEl.textContent = data.updated_count > 0
        ? `Updated ${data.updated_count} problem(s).`
        : 'Already up to date.';
      showToast(data.updated_count > 0 ? `Updated ${data.updated_count} problem(s)` : 'Problems are up to date');
    } else {
      msgEl.className = 'sync-status err';
      msgEl.textContent = (data.errors && data.errors.length) ? data.errors[0] : 'Update check failed.';
    }
  } catch (error) {
    msgEl.className = 'sync-status err';
    msgEl.textContent = error.message || 'Could not reach content feed.';
  } finally {
    btn.disabled = false;
    btn.textContent = 'Check for updates';
  }
}

function updateFilterActiveState() {
  const allDiff = Object.values(diffFilter).every(Boolean);
  const allStatus = Object.values(statusFilter).every(Boolean);
  $('filterToggle').classList.toggle('active', !(allDiff && allStatus));
}

async function loadProblemList() {
  try {
    const res = await fetch('/api/problems', { cache: 'no-store' });
    if (!res.ok) throw new Error('Could not load problems');
    const data = await res.json();
    const list = data.problems || [];
    problems = await Promise.all(list.map(async (item) => {
      try {
        const detail = await ensureProblemLoaded(item.id);
        return {
          ...item,
          summary: detail.summary || detail.blurb || '',
          estimated_minutes: detail.estimated_minutes || 8
        };
      } catch {
        return item;
      }
    }));
    if ($('problemRows')) renderBrowser();
    if (problems.length) {
      await ensureProblemLoaded(problems[0].id);
      if ($('topicCards')) renderPath();
    }
  } catch (err) {
    if ($('problemRows')) {
      const state = document.createElement('div');
      state.className = 'empty-state';
      state.textContent = 'Could not load problems. Check the local server and try again.';
      $('problemRows').replaceChildren(state);
    }
  }
}

async function ensureProblemLoaded(id) {
  if (problemCache.has(id)) {
    const cached = problemCache.get(id);
    problem = cached;
    return cached;
  }
  const res = await fetch(`/api/problems/${encodeURIComponent(id)}`, { cache: 'no-store' });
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
  if (!id) return;
  if (!$('workspaceView')) {
    goTo('workspace', id, initialTab);
    return;
  }
  try {
    await ensureProblemLoaded(id);
    stopTracePlay();
    traceState = null;
    lastRunData = null;
    activeBottomCaseIdx = 0;
    activeResultCaseIdx = 0;

    renderWorkspaceProblem();
    renderConcepts();
    renderPath();
    renderBottomCases();
    resetResultsView();

    cancelPendingDraftSave();
    const saved = await loadSavedSolution(problem.id);
    setEditorValueSilently(saved && saved.trim() ? saved : problem.starter_code);

    history.replaceState(null, '', `#problem/${problem.id}`);
    showView('workspace');
    switchLeftTab(initialTab);
    requestAnimationFrame(() => editor.refresh());
  } catch (err) {
    showToast(err.message);
  }
}

function renderWorkspaceProblem() {
  const lvl = String(problem.level || problem.difficulty || 'Starter');
  $('toolbarTitle').textContent = problem.title;
  $('levelLabel').textContent = lvl;
  $('levelLabel').className = `difficulty-badge diff-${lvl.toLowerCase()}`;

  $('problemTitle').textContent = problem.title;
  $('problemSummary').textContent = problem.summary || problem.blurb || '';
  $('problemStatement').textContent = problem.statement || problem.description || '';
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
  if (!problem || !$('topicCards')) return;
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
  $('topicCount').textContent = `Foundations · ${problem.concepts.length} topics`;
  document.querySelector('.path-progress').textContent = `${count} of ${problem.concepts.length} explored`;
}

async function openConcept(id) {
  if (!problem) return;
  const concept = problem.concepts.find((item) => item.id === id);
  if (!concept) return;
  explored.add(id);
  localStorage.setItem('logits-explored', JSON.stringify([...explored]));
  pushProgressPatch({ explored: [id] });
  renderPath();
  $('needsDialog')?.close();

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
    pushProgressPatch({ explored: ['digit-count'] });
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
    traceState = null;
    syncTraceControls();
    return;
  }
  if (value > 999999) {
    $('traceOutput').textContent = 'Try a number with six digits or fewer.';
    traceState = null;
    syncTraceControls();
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
  stopTracePlay();
  traceState = { value, rows, index: 0 };
  renderTraceState();
}

function renderTraceState() {
  if (!traceState) return;
  const row = traceState.rows[traceState.index];
  const width = Math.max(String(traceState.value).length, 1);
  const output = document.createElement('div');
  const heading = document.createElement('div');
  heading.className = 'trace-step-label';
  heading.textContent = `Step ${traceState.index + 1} of ${traceState.rows.length}`;

  const visual = document.createElement('div');
  visual.className = 'trace-visual';
  const addValue = (label, value, hot) => {
    const line = document.createElement('div');
    line.className = 'trace-value';
    const name = document.createElement('span');
    name.className = 'trace-key';
    name.textContent = label;
    const digits = document.createElement('div');
    digits.className = 'digits';
    const text = String(value);
    for (let i = 0; i < width; i += 1) {
      const cell = document.createElement('span');
      cell.className = `digit${text[i] ? '' : ' is-empty'}${hot && i === text.length - 1 ? ' is-hot' : ''}`;
      cell.textContent = text[i] || '';
      digits.append(cell);
    }
    line.append(name, digits);
    visual.append(line);
  };
  addValue('n', row.before, false);
  addValue('result', row.after, true);

  const math = document.createElement('div');
  math.className = 'trace-result';
  math.textContent = `digit = ${row.digit} · ${row.previous} × 10 + ${row.digit} = ${row.after}`;
  const code = document.createElement('code');
  code.className = 'trace-code';
  code.textContent = 'digit = n % 10; result = result * 10 + digit; n //= 10';
  output.append(heading, visual, math, code);
  $('traceOutput').replaceChildren(output);
  syncTraceControls();
}

function stepTrace(delta) {
  if (!traceState) {
    traceNumber();
    return;
  }
  traceState.index = Math.max(0, Math.min(traceState.rows.length - 1, traceState.index + delta));
  renderTraceState();
}

function syncTraceControls() {
  const hasState = Boolean(traceState);
  $('traceBack').disabled = !hasState || traceState.index === 0;
  $('traceNext').disabled = !hasState || traceState.index === traceState.rows.length - 1;
  $('tracePlay').textContent = traceTimer ? 'Pause' : 'Play';
}

function stopTracePlay() {
  if (traceTimer) clearInterval(traceTimer);
  traceTimer = null;
  if ($('tracePlay')) syncTraceControls();
}

function toggleTracePlay() {
  if (!traceState) traceNumber();
  if (!traceState) return;
  if (traceTimer) {
    stopTracePlay();
    return;
  }
  if (traceState.index === traceState.rows.length - 1) traceState.index = -1;
  traceTimer = setInterval(() => {
    if (!traceState || traceState.index >= traceState.rows.length - 1) {
      stopTracePlay();
      return;
    }
    stepTrace(1);
  }, 900);
  syncTraceControls();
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
    button.textContent = mode === 'examples' ? 'Run examples' : 'Check solution';
  }
}

function renderResults(data, mode) {
  const badge = $('resultsTabBadge');
  badge.classList.remove('hidden', 'pass', 'fail');
  badge.classList.add(data.passed ? 'pass' : 'fail');
  badge.textContent = `${data.passed_count}/${data.total_count}`;

  $('resultTitle').className = `sub-status ${data.passed ? 'passed' : 'failed'}`;
  $('resultTitle').textContent = data.passed
    ? (mode === 'examples' ? 'Examples passed' : 'Accepted')
    : 'Needs a look';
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
    pushProgressPatch({ solved: [problem.id] });
    renderBrowser();
    showToast('Accepted — progress saved locally.');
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

function initWelcomeBackdrop() {
  if (!window.SymbolsBackground || !$('welcomeBackdrop')) return;
  const lib = window.SymbolsBackground;
  let stored = null;
  try { stored = JSON.parse(localStorage.getItem(BG_STORAGE_KEY)); } catch {}
  if (stored && stored.custom) {
    bgCustomTheme = stored.custom;
    lib.registerTheme(bgCustomTheme.name, bgCustomTheme.theme);
  }
  const initial = Object.assign({
    target: $('welcomeBackdrop'),
    theme: 'auto',
    intensity: 1,
    glitch: 1,
    speed: 1,
    hover: 1,
    gap: 0.12,
    grid: 0.6,
    zoom: 1
  }, stored && stored.data ? stored.data : {});
  if (['dark', 'light', 'logits-dark', 'logits-light'].includes(initial.theme)) initial.theme = 'auto';
  welcomeBg = lib.mount(initial);
}

function initSettingsModal() {
  const lib = window.SymbolsBackground;
  const ui = welcomeBg;
  const dialog = $('settingsDialog');
  const select = $('bgThemeSelect');
  const highlightCheck = $('bgHighlightCheck');
  const slidersList = $('bgSlidersList');
  const sliderInputs = {};
  let stored = null;
  try { stored = JSON.parse(localStorage.getItem(BG_STORAGE_KEY)); } catch {}
  if (stored && stored.custom && lib) {
    bgCustomTheme = stored.custom;
    lib.registerTheme(bgCustomTheme.name, bgCustomTheme.theme);
  }
  if (ui && stored && stored.data) {
    const saved = { ...stored.data };
    if (['dark', 'light', 'logits-dark', 'logits-light'].includes(saved.theme)) saved.theme = 'auto';
    ui.set(saved);
  }

  const addThemeOption = (name) => {
    if (![...select.options].some((o) => o.value === name)) {
      select.append(new Option(name, name));
    }
  };
  if (lib && lib.themes) {
    ['auto', ...Object.keys(lib.themes)].forEach(addThemeOption);
  }
  if (bgCustomTheme) addThemeOption(bgCustomTheme.name);

  for (const [key, label, min, max, step] of BG_SLIDERS) {
    const row = document.createElement('div');
    row.className = 'slider-row';
    const lbl = document.createElement('label');
    lbl.textContent = label;
    lbl.htmlFor = `bg-slider-${key}`;
    const input = document.createElement('input');
    input.type = 'range';
    input.id = `bg-slider-${key}`;
    input.min = min;
    input.max = max;
    input.step = step;
    const val = document.createElement('span');
    val.className = 'slider-val';
    input.addEventListener('input', () => {
      const num = +input.value;
      val.textContent = Number.isInteger(step) ? String(num) : num.toFixed(2);
      applyBgSettings({ [key]: num });
    });
    sliderInputs[key] = { input, val, step };
    row.append(lbl, input, val);
    slidersList.append(row);
  }

  const syncSettingsUI = () => {
    const mode = window.AppTheme ? window.AppTheme.get() : 'light';
    document.querySelectorAll('#appModeGroup .seg-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.mode === mode);
    });
    if (!ui) return;
    const o = ui.options;
    if (typeof o.theme === 'string') addThemeOption(o.theme);
    select.value = typeof o.theme === 'string' ? o.theme : 'auto';
    highlightCheck.checked = Boolean(o.highlight);
    for (const [key, obj] of Object.entries(sliderInputs)) {
      const v = o[key];
      obj.input.value = v;
      obj.val.textContent = Number.isInteger(obj.step) ? String(v) : Number(v).toFixed(2);
    }
    $('togglePreviewPauseBtn').textContent = ui.paused ? 'Play' : 'Pause';
  };

  const saveBgSettings = () => {
    if (!ui) return;
    try {
      const o = ui.options;
      const data = {};
      BG_SAVED_KEYS.forEach((k) => { data[k] = o[k]; });
      localStorage.setItem(BG_STORAGE_KEY, JSON.stringify({ data, custom: bgCustomTheme }));
    } catch {}
  };

  const applyBgSettings = (next) => {
    if (ui) ui.set(next);
    syncSettingsUI();
    saveBgSettings();
  };

  document.querySelectorAll('#appModeGroup .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const mode = btn.dataset.mode;
      if (window.AppTheme) window.AppTheme.set(mode);
      syncSettingsUI();
    });
  });

  select.addEventListener('change', () => applyBgSettings({ theme: select.value }));
  highlightCheck.addEventListener('change', () => applyBgSettings({ highlight: highlightCheck.checked }));

  $('loadVSCodeThemeBtn').addEventListener('click', () => $('vscodeThemeFile').click());
  $('vscodeThemeFile').addEventListener('change', async () => {
    const file = $('vscodeThemeFile').files[0];
    if (!file || !lib) return;
    try {
      const text = await file.text();
      let parsed = null;
      try { parsed = JSON.parse(text); } catch {}
      if (!(parsed && parsed.bg && parsed.fg)) parsed = lib.fromVSCode(text);
      const name = file.name.replace(/(-color-theme)?\.jsonc?$/i, '');
      lib.registerTheme(name, parsed);
      bgCustomTheme = { name, theme: parsed };
      addThemeOption(name);
      applyBgSettings({ theme: name, highlight: true });
      $('settingsNote').textContent = `Loaded "${name}"`;
    } catch {
      $('settingsNote').textContent = 'Could not read that theme file';
    }
    $('vscodeThemeFile').value = '';
  });

  $('resetSettingsBtn').addEventListener('click', () => {
    bgCustomTheme = null;
    try { localStorage.removeItem(BG_STORAGE_KEY); } catch {}
    applyBgSettings({
      theme: 'auto', highlight: true, zoom: 1, gap: 0.12, spacing: 0, grid: 0.6,
      intensity: 1, hover: 1, hoverRadius: 160, ditherSize: 4, glitch: 1, speed: 1
    });
    $('settingsNote').textContent = 'Defaults restored';
  });

  $('togglePreviewPauseBtn').addEventListener('click', () => {
    if (!ui) return;
    if (ui.paused) ui.resume();
    else ui.pause();
    syncSettingsUI();
  });

  $('copyBgConfigBtn').addEventListener('click', async () => {
    if (!ui) return;
    const o = ui.options;
    const data = {};
    BG_SAVED_KEYS.forEach((k) => { data[k] = o[k]; });
    const code = `SymbolsBackground.mount(${JSON.stringify(data, null, 2)});`;
    try {
      await navigator.clipboard.writeText(code);
      $('settingsNote').textContent = 'Config copied to clipboard';
    } catch {
      console.log(code);
      $('settingsNote').textContent = 'Clipboard blocked — logged to console';
    }
  });

  $('closeSettingsBtn').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog) dialog.close();
  });

  window.__syncSettingsModal = syncSettingsUI;
}

function openSettings() {
  const dialog = $('settingsDialog');
  dialog.showModal();
  if (window.__syncSettingsModal) window.__syncSettingsModal();
}

function showView(view) {
  if (view !== 'workspace') stopTracePlay();
  for (const name of ['welcome', 'browser', 'workspace', 'learning']) {
    const node = $(`${name}View`);
    if (node) node.classList.toggle('hidden', view !== name);
  }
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
  resizerV.addEventListener('keydown', (e) => {
    if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
    e.preventDefault();
    const rect = mainWs.getBoundingClientRect();
    const current = (leftPane.getBoundingClientRect().width / rect.width) * 100;
    const next = Math.min(70, Math.max(25, current + (e.key === 'ArrowRight' ? 2 : -2)));
    leftPane.style.width = `${next}%`;
    editor.refresh();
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
  resizerH.addEventListener('keydown', (e) => {
    if (!['ArrowUp', 'ArrowDown'].includes(e.key)) return;
    e.preventDefault();
    const rect = rightPane.getBoundingClientRect();
    const current = (topPane.getBoundingClientRect().height / rect.height) * 100;
    const next = Math.min(80, Math.max(25, current + (e.key === 'ArrowDown' ? 3 : -3)));
    topPane.style.height = `${next}%`;
    editor.refresh();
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
