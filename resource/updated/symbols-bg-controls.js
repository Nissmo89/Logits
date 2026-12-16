/*
 * symbols-bg-controls.js — optional settings panel for symbols-bg.js
 *
 *   SymbolsControls.attach(bg, { open: false });
 *
 * Keys: T dark/light, + / - zoom, 0 reset zoom, H highlighting, Space pause.
 * Alt + mouse wheel also zooms. Settings are remembered per browser.
 */
(function (global) {
'use strict';

const KEY = 'symbols-bg';
const SAVED = ['theme', 'highlight', 'zoom', 'gap', 'spacing', 'grid', 'intensity', 'hover',
  'hoverRadius', 'ditherSize', 'glitch', 'speed'];
const SLIDERS = [
  ['zoom', 'Zoom', 0.35, 3, 0.05], ['gap', 'Tile gap', 0, 1, 0.05], ['spacing', 'Cell gap', 0, 1, 0.05],
  ['grid', 'Grid', 0, 1, 0.05], ['intensity', 'Brightness', 0.15, 1, 0.05],
  ['hover', 'Hover dither', 0, 1, 0.05], ['hoverRadius', 'Hover size', 60, 360, 10],
  ['ditherSize', 'Dither pixel', 2, 12, 1], ['glitch', 'Glitch', 0, 1, 0.05], ['speed', 'Speed', 0, 3, 0.1],
];
const CSS = `
.sbg{position:fixed;right:16px;bottom:16px;z-index:2147483000;font:12px/1.4 ui-monospace,"JetBrains Mono",monospace;
  color:var(--f);text-align:right}
.sbg button,.sbg select{font:inherit;color:inherit;background:var(--b);border:1px solid color-mix(in srgb,var(--f) 25%,transparent);
  border-radius:6px;padding:6px 10px;cursor:pointer}
.sbg :focus-visible{outline:2px solid var(--a);outline-offset:2px}
.sbg section{display:grid;gap:8px;width:250px;max-width:calc(100vw - 32px);max-height:calc(100vh - 80px);overflow:auto;
  box-sizing:border-box;margin-bottom:8px;padding:12px;text-align:left;background:color-mix(in srgb,var(--b) 92%,transparent);
  border:1px solid color-mix(in srgb,var(--f) 20%,transparent);border-radius:10px;backdrop-filter:blur(8px)}
.sbg section[hidden]{display:none}
.sbg label{display:grid;grid-template-columns:90px 1fr;align-items:center;gap:8px}
.sbg input[type=range]{width:100%;accent-color:var(--a);margin:0}
.sbg input[type=checkbox]{justify-self:start;accent-color:var(--a)}
.sbg .row{display:flex;gap:6px;flex-wrap:wrap}
.sbg .row button{flex:1}
.sbg small{opacity:.7;min-height:1.4em}`;

function attach(bg, opts) {
  if (!bg) return null;
  const lib = global.SymbolsBackground;
  const defaults = bg.options;
  const el = (tag, props, ...kids) => {
    const n = Object.assign(document.createElement(tag), props);
    n.append(...kids);
    return n;
  };
  const style = el('style', { textContent: CSS });
  const panel = el('section', { id: 'sbg-panel', hidden: !(opts && opts.open) });
  const toggle = el('button', { type: 'button', textContent: '⚙ background' });
  toggle.setAttribute('aria-controls', 'sbg-panel');
  const root = el('div', { className: 'sbg' }, panel, toggle);
  document.head.append(style);
  document.body.append(root);
  const open = v => { panel.hidden = !v; toggle.setAttribute('aria-expanded', String(v)); };
  toggle.onclick = () => open(panel.hidden);
  open(!panel.hidden);

  let custom = null;                  // imported theme, kept so it survives reloads
  const save = () => {
    try {
      const o = bg.options, data = {};
      SAVED.forEach(k => { data[k] = o[k]; });
      localStorage.setItem(KEY, JSON.stringify({ data, custom }));
    } catch (e) { /* storage blocked: settings just don't persist */ }
  };
  const inputs = {};
  const sync = () => {
    const o = bg.options;
    for (const [k, input] of Object.entries(inputs)) {
      if (input.type === 'checkbox') input.checked = o[k];
      else input.value = typeof o[k] === 'string' || typeof o[k] === 'number' ? o[k] : 'custom';
    }
  };
  const apply = next => { bg.set(next); sync(); save(); };

  const themeSelect = el('select', {});
  const addTheme = name => {
    if (![...themeSelect.options].some(o => o.value === name)) themeSelect.append(new Option(name, name));
  };
  ['auto', ...Object.keys(lib.themes)].forEach(addTheme);
  themeSelect.onchange = () => apply({ theme: themeSelect.value });
  inputs.theme = themeSelect;
  panel.append(el('label', {}, 'Theme', themeSelect));

  const highlight = el('input', { type: 'checkbox' });
  highlight.onchange = () => apply({ highlight: highlight.checked });
  inputs.highlight = highlight;
  panel.append(el('label', {}, 'Highlighting', highlight));

  for (const [key, label, min, max, step] of SLIDERS) {
    const input = el('input', { type: 'range', min, max, step });
    input.oninput = () => apply({ [key]: +input.value });
    inputs[key] = input;
    panel.append(el('label', {}, label, input));
  }

  const note = el('small', {});
  note.setAttribute('role', 'status');
  const button = (text, fn) => el('button', { type: 'button', textContent: text, onclick: fn });
  const mode = () => { bg.toggleMode(); sync(); save(); };
  const pause = button('Pause', () => {
    bg.paused ? bg.resume() : bg.pause();
    pause.textContent = bg.paused ? 'Play' : 'Pause';
  });
  const useCustom = (t, name) => {
    lib.registerTheme(name, t);
    custom = { name, theme: t };
    addTheme(name);
    apply({ theme: name, highlight: true });
  };
  const file = el('input', { type: 'file', accept: '.json,.jsonc,application/json', hidden: true });
  file.onchange = async () => {
    const f = file.files[0];
    if (!f) return;
    try {
      const text = await f.text();
      let t;
      try { t = JSON.parse(text); } catch (e) { t = null; }
      if (!(t && t.bg && t.fg)) t = lib.fromVSCode(text);    // our format, else VS Code
      useCustom(t, f.name.replace(/(-color-theme)?\.jsonc?$/i, ''));
      note.textContent = 'Theme loaded';
    } catch (e) {
      note.textContent = 'Could not read that theme file';
    }
    file.value = '';
  };
  const copy = button('Copy config', async () => {
    const o = bg.options, data = {};
    SAVED.forEach(k => { if (o[k] !== lib_default(k)) data[k] = o[k]; });
    if (custom && data.theme === custom.name) data.theme = custom.theme;
    const code = `SymbolsBackground.mount(${JSON.stringify(data, null, 2)});`;
    try { await navigator.clipboard.writeText(code); note.textContent = 'Copied'; }
    catch (e) { console.log(code); note.textContent = 'Clipboard blocked, see console'; }
  });
  const lib_default = k => defaults[k];
  panel.append(
    el('div', { className: 'row' }, button('Dark / light', mode), pause),
    el('div', { className: 'row' }, button('Load theme…', () => file.click()), copy),
    el('div', { className: 'row' }, button('Reset', () => {
      const d = {};
      SAVED.forEach(k => { d[k] = defaults[k]; });
      apply(d);
      try { localStorage.removeItem(KEY); } catch (e) { /* ignore */ }
    })),
    file, note);

  try {
    const stored = JSON.parse(localStorage.getItem(KEY));
    if (stored) {
      if (stored.custom) {
        custom = stored.custom;
        lib.registerTheme(custom.name, custom.theme);
        addTheme(custom.name);
      }
      bg.set(stored.data);
    }
  } catch (e) { /* ignore bad or blocked storage */ }
  sync();

  const zoomBy = f => apply({ zoom: Math.round(bg.options.zoom * f * 100) / 100 });
  const onKey = e => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
    if (e.target.closest && e.target.closest('input,textarea,select,button,a,[contenteditable]')) return;
    if (e.key === 't' || e.key === 'T') mode();
    else if (e.key === '+' || e.key === '=') zoomBy(1.15);
    else if (e.key === '-') zoomBy(1 / 1.15);
    else if (e.key === '0') apply({ zoom: 1 });
    else if (e.key === 'h' || e.key === 'H') apply({ highlight: !bg.options.highlight });
    else if (e.key === ' ') { e.preventDefault(); pause.click(); }
  };
  const onWheel = e => {
    if (!e.altKey) return;
    e.preventDefault();
    zoomBy(Math.exp(-e.deltaY * 0.0012));
  };
  global.addEventListener('keydown', onKey);
  global.addEventListener('wheel', onWheel, { passive: false });
  const unsubscribe = bg.subscribe(t => {
    root.style.setProperty('--b', t.bg);
    root.style.setProperty('--f', t.fg);
    root.style.setProperty('--a', t.accent);
    if (typeof bg.options.theme === 'string') addTheme(bg.options.theme);
    sync();            // also reflects changes made from your own code
  });

  return {
    element: root,
    destroy() {
      unsubscribe();
      global.removeEventListener('keydown', onKey);
      global.removeEventListener('wheel', onWheel);
      root.remove(); style.remove();
    },
  };
}

global.SymbolsControls = { attach };
})(window);
