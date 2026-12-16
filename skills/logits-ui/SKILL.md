---
name: logits-ui
description: Apply and extend the Logits interface (WebGL glass over a code-symbol backdrop) across every view. Use for any change to web/index.html, web/style.css, web/app.js UI code, dialogs, or new pages.
---

# Logits UI

Logits is Brilliant × LeetCode: a learner sees an idea move, then writes the code.
The interface is **optical glass over a field of code**. Treat the app as one system
of views, never as separately styled pages.

`logits-ui-preview.html` is the visual target. Open it before editing. Its `mock.js`
block is a stand-in for `app.js`; do not copy it into the app.

## 0. Kit

| File | Goes to | Job |
|---|---|---|
| `symbols-bg.js` | `web/symbols-bg.js` (replace) | Symbol backdrop **and** the WebGL glass pass |
| `logits-ui.js` | `web/logits-ui.js` (new) | Glass surfaces, per-view backdrop levels, theme sync, hero demo |
| `logits-ui.css` | replaces `web/style.css` | Tokens and styles for all views |
| `logits-fonts.css` | `web/logits-fonts.css` (new) | JetBrains Mono, offline |

Stack stays vanilla. No framework, no CSS `backdrop-filter`, no new CDN.

## 1. Integrate, in this order

1. **Inventory state classes first.** The handoff omits some markup, so the new CSS
   guesses it. Run `grep -nE "classList|className|setAttribute\(" web/app.js` and read the
   old `style.css` for state selectors. Every class the JS creates or toggles needs a rule.
   Check especially: dropdown open state, toast visible state (the kit styles
   `.show`, `.visible`, `.active`), problem row internals, result case pills, trace rows,
   empty states. Port anything missing into the new stylesheet. Diff `web/symbols-bg.js`
   before replacing it, in case it has local edits.
2. `index.html` head: add `/logits-fonts.css` before `/style.css`. Keep `/theme.js` first.
3. `index.html` body end: `symbols-bg.js`, then `logits-ui.js`, then `app.js`.
4. If the Rust server lists static files explicitly (or embeds them), register the new ones.
5. `app.js`:
   - Delete the mount inside `initWelcomeBackdrop()` and the second mount on
     `#settingsPreviewCanvas`. There is **one** canvas for the whole app.
   - In settings code, use `window.LogitsUI.background` as the instance
     (`set`, `pause`, `resume`, `paused`, `options`). Guard for a missing `LogitsUI`.
   - Remove the `welcomeBg.pause()/resume()` line in `showView`. The kit watches view classes.
   - In `#bgThemeSelect`, add `auto` first and make it the default (follows dark/light).
     Migrate a saved `dark` or `light` backdrop value to `auto`.
   - Reset defaults: `theme: 'auto', intensity: 1, glitch: 1, speed: 1, hover: 1, gap: .12, grid: .6, zoom: 1`.
6. `initResizers()`: gutters are now 12px, not 5px. Verify the drag math.

## 2. Design tokens

Use the variables in `:root`. Never write a raw hex in a component.

- **Ink** `--bg #070b17`, **text** `--text`, **ice** `--accent #7cc4ff`.
- **Status** lime = passed/easy, saffron = medium, rose = failed/hard, violet = keywords.
- **Spectrum** appears only on glass rims and backdrop glitches. Never as a CSS gradient.
- **Type** JetBrains Mono for headings, numbers and code. System sans for reading.
  Sizes 12, 14, 16, 20, 28, 56. Reading width ≤ 68ch.
- **Ligatures off** in all code. A learner must see `!=` and `->` as typed.
- **Spacing** 4, 8, 12, 16, 24, 32, 48. Gutter between panes is 12.
- **Radius** pane 22, card 14, control 10, pill for bars and tabs.

## 3. Skill: WebGL glass

Glass is drawn by the shader *behind* the DOM, at each element's rectangle. A glass
element is therefore transparent in CSS.

| Tier | Use | Tint |
|---|---|---|
| `hero` | Welcome only | lightest, strongest refraction |
| `bar` | Top bars, toolbar | light |
| `panel` | Default page surface | medium |
| `dense` | Editor, problem text | heavy, for reading |
| `sheet` | Dialogs, settings | medium-heavy, thick edge |

Rules:

1. **One layer.** Never glass inside glass. Inside a pane, group with `--surface` tint.
2. **Panes stay still, content scrolls inside them.** A pane that moves with page scroll
   can trail by a frame. Desktop views are fixed to `100dvh` for this reason.
3. New surface: add its selector to the solid and `.glass-on` lists in CSS, then
   `LogitsUI.addPane('.my-thing', 'panel')`. Keep under about 12 panes per view.
4. Glass refracts only the backdrop, never other DOM. So menus and toasts are solid,
   and the page hides while a modal is open. Do not "fix" this with `backdrop-filter`.
5. Every surface must be readable solid. No WebGL2, lost context and reduced
   transparency all fall back to `--solid`.
6. Do not put `overflow`, shadows or backgrounds on a pane to fake the glass edge.

## 4. Skill: layout, view by view

Every view = one top bar + one or more panes, 12px gutters.

```
Welcome                      Problems                     Workspace
[ bar ........... ]          [ bar ................ ]     [ toolbar .............. ]
   [ hero ] [ demo ]            [ title            ]      [ problem ] | [ editor  ]
                                [ search sort      ]      [ lesson  ] |-----------
                                [ list (scrolls)   ]      [ results ] | [ cases   ]

Learning path                Roadmap dialog               Settings
[ bar ........... ]          page hidden,                 right side sheet,
  [ intro + cards ]          one centred sheet            backdrop is the preview
```

Text is left aligned. Below 820px: one column, the page scrolls, bars are not sticky.

Backdrop loudness is set by the kit: welcome loud, browse and learning medium,
workspace quiet and still, settings full. Change `MOOD` in `logits-ui.js`, not per page.

A new page gets: the shared `.header`, a `.…-shell` pane, a `MOOD` entry, and a
`showView` entry. Add its pane to `PANES`.

## 5. Skill: components

- **Buttons:** one `.btn-primary` per view (Start solving, Check solution).
  `.btn-accent` for the learning-help action. Everything else `.btn`.
- **Problem rows:** status, title over one-line summary, minutes, level. Whole row is
  clickable and keyboard reachable.
- **Tabs:** pill group; the active tab is a raised tint, not an underline.
- **Results:** lead with the verdict, then case pills, then Input / Expected / Your output.
  Colour is never the only signal; keep the words.
- **Empty states:** say what to do next ("No problems match. Clear the filters.").
- **Errors:** what happened and how to fix it. No apologies.

## 6. Skill: teach visually

This is what separates Logits from a judge site. In lessons and the playground:

- Show values as **objects** (digit cells like `.digit`), not only sentences.
- One step = one change. Highlight what moved with `.is-hot`; keep the rest still.
- Show the line of code that caused the change next to the picture.
- Give Back, Next and Play controls. Never autoplay a lesson; the welcome demo is the one exception.
- Respect reduced motion by jumping between states.

Upgrade `#traceOutput` this way first: rows for `n`, `digit`, `result`, plus the code line.
Build nodes with `textContent`.

## 7. Skill: copy

Sentence case. Plain verbs. An action keeps one name from button to toast.

| Now | Use |
|---|---|
| `Start solving →` | Start solving |
| `▶ Run Examples` | Run examples |
| `✓ Check Solution` | Check solution |
| `? What do I need first?` | What do I need first? |
| `YOUR LEARNING PATH`, `THE FLOW`, `INPUT` | Sentence case |

`runCheck()` rewrites the two button labels in its `finally` block; change them there too.

Add the welcome demo after `.welcome-hero`:

```html
<aside class="hero-demo" id="heroTrace" aria-label="Example: reversing 1234 one digit at a time">
  <p class="demo-title">Reverse a number, one digit at a time</p>
  <div class="demo-row"><span>n</span><div class="digits" data-role="n"></div></div>
  <div class="demo-row"><span>result</span><div class="digits" data-role="result"></div></div>
  <code data-role="code"></code>
</aside>
```

## 8. Reject on sight

- CSS `backdrop-filter`, gradient text, gradient buttons, neon glows
- Identical cards for everything, or cards inside cards inside cards
- All-caps eyebrow labels, arrows glued to button text, emoji as icons
- Hover lift or fade-in on every element
- A second WebGL canvas
- Centred paragraphs, or text straight on the backdrop without a pane

## 9. Keep these contracts

All element IDs in the handoff; `#problems` and `#problem/<id>` hashes; `/api/*` payloads;
`localStorage` keys; keyboard access for tabs and rows; one-column workspace below 820px;
`textContent` for all content and user strings; `.hidden` switches views.

## 10. Done means checked

Screenshot each view and compare with the preview:

- [ ] Welcome, Problems, Workspace (all three tabs), Learning, both dialogs
- [ ] Dark and light; widths 390, 820, 1440
- [ ] Drag both resizers: glass follows
- [ ] Open and filter every dropdown; show a toast; run and fail a test
- [ ] Keyboard only: focus is always visible
- [ ] Reduced motion: backdrop is still
- [ ] WebGL disabled: solid surfaces, fully usable
- [ ] Console clean; typing in the editor stays smooth


