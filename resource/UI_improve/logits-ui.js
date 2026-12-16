/*
 * logits-ui.js — one glass system for every Logits view.
 * Load after symbols-bg.js and before app.js.
 *
 *   LogitsUI.background   use wherever app.js used the welcome/preview SymbolsBackground
 *                         instance: set(), pause(), resume(), paused, options
 *   LogitsUI.addPane(selector, tier)   make another surface glass
 */
(function () {
'use strict';
const root = document.documentElement;
const lib = window.SymbolsBackground;

// ---- backdrop palettes that belong to the product ----
const palette = (bg, fg, accent, t) => ({ bg, fg, accent,
  tokens: Object.fromEntries(lib.tokens.map((k, i) => [k, t.split(' ')[i]])) });
// number letter operator comparison arrow bracket comment special
if (lib) {
  lib.registerTheme('logits-dark', palette('#070b17', '#9aabdc', '#7cc4ff',
    '#7cc4ff #8b97c4 #c3a6ff #ffd27a #7ee2a8 #93a8ff #4d5a85 #ff8fa3'));
  lib.registerTheme('logits-light', palette('#e8ecf6', '#566291', '#1d5fd6',
    '#1d5fd6 #6b759e #7a4fd0 #b26b00 #12805a #3d55c4 #9aa3c2 #c23a5b'));
}

// ---- how loud the backdrop is on each view (multiplies the user's own settings) ----
const MOOD = {
  welcome:   { intensity: 0.85, glitch: 0.8, speed: 1,   hover: 1 },
  browser:   { intensity: 0.55, glitch: 0.3, speed: 0.6, hover: 0.7 },
  workspace: { intensity: 0.28, glitch: 0,   speed: 0.3, hover: 0 },
  learning:  { intensity: 0.55, glitch: 0.2, speed: 0.6, hover: 0.7 },
  settings:  { intensity: 1,    glitch: 1,   speed: 1,   hover: 1 },
};

// ---- glass tiers. Glass is for the outer surface only, never glass on glass ----
const TIERS = {
  hero:  { alpha: 0.5,  refract: 54, depth: 40, shadow: 0.4 },   // welcome only
  bar:   { alpha: 0.46, refract: 20, depth: 14, shadow: 0.22 },
  panel: { alpha: 0.66, refract: 36, depth: 28, shadow: 0.34 },
  dense: { alpha: 0.86, refract: 22, depth: 18, shadow: 0.34 },  // code and long reading
  sheet: { alpha: 0.74, refract: 52, depth: 40, shadow: 0.5 },   // dialogs
};
const PANES = [
  ['.welcome-topbar, .header, .toolbar', 'bar'],
  ['.welcome-hero', 'hero'], ['.hero-demo', 'hero'],
  ['.browser-container', 'panel'],
  ['.left-pane', 'dense'], ['.top-pane', 'dense'], ['.bottom-pane', 'panel'],
  ['.learning-shell', 'panel'],
  ['dialog[open]', 'sheet'],
];

const $ = id => document.getElementById(id);
const appLight = () => root.getAttribute('data-theme') === 'light';
const user = { theme: 'auto', intensity: 1, glitch: 1, speed: 1, hover: 1 };
let bg = null, applied = '';

function view() {
  if ($('settingsDialog') && $('settingsDialog').open) return 'settings';
  return ['welcome', 'browser', 'workspace', 'learning']
    .find(n => $(n + 'View') && !$(n + 'View').classList.contains('hidden')) || 'welcome';
}

function apply() {
  if (!bg) return;
  const mood = MOOD[view()];
  const next = {
    theme: user.theme === 'auto' ? (appLight() ? 'logits-light' : 'logits-dark') : user.theme,
  };
  for (const k of ['intensity', 'glitch', 'speed', 'hover']) next[k] = user[k] * mood[k];
  const key = JSON.stringify(next);
  if (key !== applied) { applied = key; bg.set(next); }
}

let tint = [0.05, 0.07, 0.13], tintBoost = 0;
function readTint() {
  const css = getComputedStyle(root);
  const hex = css.getPropertyValue('--glass-tint').trim().replace('#', '');
  if (hex.length === 6) tint = [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
  tintBoost = parseFloat(css.getPropertyValue('--glass-boost')) || 0;
}

function panes() {
  const out = [];
  for (const [selector, tier] of PANES) {
    for (const el of document.querySelectorAll(selector)) {
      if (!el.getClientRects().length) continue;
      const css = getComputedStyle(el);
      if (css.visibility === 'hidden') continue;
      const r = el.getBoundingClientRect(), t = TIERS[tier];
      out.push({ x: r.left, y: r.top, w: r.width, h: r.height, r: parseFloat(css.borderTopLeftRadius) || 0, tint,
        alpha: Math.min(0.96, t.alpha + tintBoost), refract: t.refract, depth: t.depth,
        shadow: appLight() ? t.shadow * 0.45 : t.shadow });
    }
  }
  return out;
}

// ---- welcome demo: the reverse-integer loop, visible ----
function heroTrace() {
  const host = $('heroTrace');
  if (!host) return;
  const part = name => host.querySelector(`[data-role="${name}"]`);
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const start = 1234;
  const states = [{ n: start, result: 0, code: 'result = 0' }];
  for (let n = start, result = 0; n; ) {
    const digit = n % 10;
    result = result * 10 + digit;
    n = Math.floor(n / 10);
    states.push({ n, result, moved: digit, code: `result = result * 10 + ${digit}` });
  }
  const width = String(start).length;
  const draw = (name, value, hot) => {
    const text = value ? String(value) : '';
    part(name).replaceChildren(...Array.from({ length: width }, (_, i) => {
      const cell = document.createElement('span');
      cell.textContent = text[i] || '';
      cell.className = 'digit' + (text[i] ? '' : ' is-empty') + (hot && i === text.length - 1 ? ' is-hot' : '');
      return cell;
    }));
  };
  let step = 0;
  const show = () => {
    const s = states[step];
    draw('n', s.n, false);
    draw('result', s.result, s.moved !== undefined);
    part('code').textContent = s.code;
  };
  if (still.matches) step = states.length - 1;
  show();
  setInterval(() => {
    if (still.matches || document.hidden || view() !== 'welcome') return;
    step = (step + 1) % states.length;
    show();
  }, 1500);
}

function init() {
  heroTrace();
  if (!lib) return;
  bg = lib.mount({ theme: appLight() ? 'logits-light' : 'logits-dark', fps: 30, zoom: 1,
    gap: 0.12, grid: 0.6, glitchChance: 0.14 });
  if (!bg) return;                       // no WebGL2: CSS solid surfaces stay
  bg.canvas.classList.add('logits-backdrop');
  readTint();

  const solid = matchMedia('(prefers-reduced-transparency: reduce)');
  const useGlass = () => {
    if (solid.matches) { bg.setGlass(null); root.classList.remove('glass-on'); bg.redraw(); }
    else bg.setGlass({ panels: panes, onState: on => root.classList.toggle('glass-on', on) });
  };
  solid.addEventListener('change', useGlass);
  useGlass();

  const refresh = () => { readTint(); apply(); bg.redraw(); };
  document.addEventListener('apptheme', refresh);
  const watch = new MutationObserver(apply);
  for (const id of ['welcomeView', 'browserView', 'workspaceView', 'learningView']) {
    if ($(id)) watch.observe($(id), { attributes: true, attributeFilter: ['class'] });
  }
  document.querySelectorAll('dialog').forEach(d => watch.observe(d, { attributes: true, attributeFilter: ['open'] }));
  apply();
}

// app.js talks to this instead of a raw instance, so view moods are never overwritten
const background = {
  set(next) {
    const rest = Object.assign({}, next);
    for (const k of Object.keys(user)) if (k in rest) { user[k] = rest[k]; delete rest[k]; }
    if (bg && Object.keys(rest).length) bg.set(rest);
    applied = ''; apply();
  },
  pause() { bg && bg.pause(); },
  resume() { bg && bg.resume(); },
  get paused() { return bg ? bg.paused : true; },
  get options() { return Object.assign({}, bg ? bg.options : {}, user); },
};

window.LogitsUI = {
  background,
  get applied() { return bg ? bg.options : null; },   // what the backdrop is really using
  addPane(selector, tier) { PANES.push([selector, TIERS[tier] ? tier : 'panel']); bg && bg.redraw(); },
};
init();
})();
