/*
 * symbols-bg.js — animated code-symbol background (WebGL2, no dependencies)
 *
 *   const bg = SymbolsBackground.mount({ theme: 'nord', zoom: 1, hover: 1 });
 *   bg.set({ theme: 'light' });   bg.toggleMode();   bg.set({ zoom: 1.6, gap: 0.3 });
 *
 * A theme is { bg, fg, accent?, grid?, tokens?: { number, letter, operator, comparison,
 * arrow, bracket, comment, special }, symbols?: { '=>': '#f00' } }. Pass a name or an object.
 * SymbolsBackground.fromVSCode(json) converts a VS Code colour theme.
 *
 * Glass: bg.setGlass({ panels: () => [{x,y,w,h,r,tint,alpha,refract,depth,shadow}], onState })
 * draws refractive frosted panels (CSS px, relative to the canvas) in the same WebGL context.
 *
 * Glyph outlines: JetBrains Mono ExtraBold 2.242, SIL Open Font License 1.1.
 */
(function (global) {
'use strict';

const SYMS = ["!", "@", "#", "$", "%", "^", "&", "*", "+=", "-=", "==", "!=", "/=", "<=", ">=", "=>", "->", "{}", "[]", "()", "</>", "//", "&&", "||", "::", "++", "??", "|>", "~", ";"];
const TOKENS = ['number', 'letter', 'operator', 'comparison', 'arrow', 'bracket', 'comment', 'special'];
const CLASS = {
  comparison: '== != <= >=', arrow: '=> -> |>', bracket: '{} [] () </>', comment: '//',
  special: '@ # $ :: ;',
};
const classOf = s => Object.keys(CLASS).find(k => CLASS[k].split(' ').includes(s)) || 'operator';

const theme = (bg, fg, accent, t) => ({ bg, fg, accent,
  tokens: t ? Object.fromEntries(TOKENS.map((k, i) => [k, t.split(' ')[i]])) : {} });
// token order: number letter operator comparison arrow bracket comment special
const THEMES = {
  'dark': theme('#000000', '#f2f2f2', '#7dd3fc',
    '#f472b6 #e5e7eb #a78bfa #fbbf24 #7dd3fc #c4b5fd #9ca3af #fb7185'),
  'light': theme('#ffffff', '#171717', '#2563eb',
    '#b45309 #171717 #7c3aed #b45309 #2563eb #6d28d9 #6b7280 #be123c'),
  'nord': theme('#2e3440', '#eceff4', '#88c0d0',
    '#b48ead #d8dee9 #81a1c1 #ebcb8b #88c0d0 #8fbcbb #616e88 #d08770'),
  'dracula': theme('#282a36', '#f8f8f2', '#bd93f9',
    '#bd93f9 #f8f8f2 #ff79c6 #ffb86c #8be9fd #f1fa8c #6272a4 #50fa7b'),
  'gruvbox': theme('#282828', '#ebdbb2', '#fabd2f',
    '#d3869b #ebdbb2 #fe8019 #fabd2f #8ec07c #83a598 #928374 #b8bb26'),
  'tokyo-night': theme('#1a1b26', '#c0caf5', '#7aa2f7',
    '#ff9e64 #c0caf5 #89ddff #bb9af7 #7dcfff #9ece6a #565f89 #f7768e'),
  'github-light': theme('#ffffff', '#24292f', '#0969da',
    '#0550ae #24292f #cf222e #953800 #8250df #116329 #6e7781 #0a3069'),
  'latte': theme('#eff1f5', '#4c4f69', '#8839ef',
    '#fe640b #4c4f69 #04a5e5 #df8e1d #8839ef #179299 #9ca0b0 #d20f39'),
};

function rgb(hex) {
  let h = String(hex).trim().replace('#', '');
  if (h.length === 3 || h.length === 4) h = h.replace(/./g, '$&$&');
  const c = [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
  return c.some(Number.isNaN) ? [1, 0, 1] : c;
}
const mixc = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const lum = c => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

// VS Code theme (object or JSON/JSONC text) -> our theme
function fromVSCode(src) {
  if (typeof src === 'string') {
    const str = '"(?:\\\\.|[^"\\\\])*"';
    src = src.replace(new RegExp(`(${str})|//.*|/\\*[\\s\\S]*?\\*/`, 'g'), (m, s) => s || '');
    src = JSON.parse(src.replace(new RegExp(`(${str})|,(?=\\s*[}\\]])`, 'g'), (m, s) => s || ''));
  }
  const ui = src.colors || {}, rules = [];
  let base = {};
  for (const r of src.tokenColors || []) {
    const color = r.settings && r.settings.foreground;
    if (!color) continue;
    if (!r.scope) { base = r.settings; continue; }
    for (const s of [].concat(r.scope).flatMap(x => x.split(','))) rules.push([s.trim(), color]);
  }
  // most specific rule that covers the wanted scope, else the first rule below it
  const find = (...wanted) => {
    for (const w of wanted) {
      const up = rules.filter(([s]) => w === s || w.startsWith(s + '.'))
        .sort((a, b) => b[0].length - a[0].length)[0];
      const hit = up || rules.find(([s]) => s.startsWith(w + '.'));
      if (hit) return hit[1];
    }
  };
  const light = src.type === 'light';
  const bg = ui['editor.background'] || base.background || (light ? '#ffffff' : '#1e1e1e');
  const fg = ui['editor.foreground'] || base.foreground || (light ? '#222222' : '#d4d4d4');
  return { bg, fg, accent: find('entity.name.function', 'keyword') || fg, tokens: {
    number: find('constant.numeric', 'constant'),
    letter: find('variable', 'entity.name'),
    operator: find('keyword.operator', 'keyword'),
    comparison: find('keyword.operator.comparison', 'keyword.control', 'keyword'),
    arrow: find('storage.type.function.arrow', 'storage', 'keyword'),
    bracket: find('punctuation.bracket', 'meta.brace', 'punctuation', 'support.type'),
    comment: find('comment'),
    special: find('constant.language', 'support', 'string'),
  } };
}

const DEFAULTS = {
  target: null,         // element to fill; null = whole viewport
  theme: 'light',       // name, theme object, or 'auto' (follows the OS)
  darkTheme: 'dark',    // used by 'auto' and toggleMode()
  lightTheme: 'light',
  highlight: true,      // per-token syntax colours
  intensity: 1,         // 0..1 foreground strength; ~0.4 behind body text
  zoom: 1,              // 0.35..3
  cellSize: 0,          // CSS px per cell at zoom 1; 0 = scale with viewport
  gap: 0,               // 0..1 gap between the small tiles
  spacing: 0,           // 0..1 gap between cells
  grid: 1,              // 0..1 grid lines and + marks
  hover: 1,             // 0..1 dither disc under the pointer, 0 = off
  hoverRadius: 170,     // CSS px
  ditherSize: 4,        // CSS px per dither pixel
  speed: 1,
  symbolRatio: 0.45,
  symbolSpeed: 1,
  glitch: 1,
  glitchChance: 0.22,
  dispersion: 0.0006,
  maxTaps: 11,
  fps: 60,
  maxDpr: 2,
  maxPixels: 3840 * 2160,
  adaptive: true,
};

const VERT = `#version 300 es
void main(){ gl_Position = vec4(vec2((gl_VertexID & 1)*4 - 1, (gl_VertexID & 2)*2 - 1), 0.0, 1.0); }`;

const FRAG = `#version 300 es
precision highp float;
precision highp int;
precision highp usampler2D;

const uint FONT[36] = uint[36](
    0x34451446u, 0x0C104108u, 0x35076416u, 0x36416416u, 0x04D41042u, 0x35415056u,
    0x35455076u, 0x30410416u, 0x35455456u, 0x36415456u, 0x35455416u, 0x35475456u,
    0x35041076u, 0x35451445u, 0x3504D076u, 0x0104D076u, 0x35459076u, 0x11455462u,
    0x04104038u, 0x36410418u, 0x31455E62u, 0x35041042u, 0x1145176Au, 0x3145145Au,
    0x35451456u, 0x03075456u, 0x25451456u, 0x33475456u, 0x36415076u, 0x04104136u,
    0x1D451462u, 0x34451462u, 0x3F651462u, 0x11476462u, 0x04137462u, 0x35084C16u);
#define SYM_COUNT 30
const int symChunk[31] = int[31](
    0, 6, 27, 32, 48, 69, 72, 86, 97, 101, 104, 106, 109, 111, 115, 119,
    122, 124, 146, 148, 162, 167, 169, 197, 199, 215, 218, 240, 243, 251, 257);
const vec2 symHalf[30] = vec2[30](
    vec2(0.0880,0.3594), vec2(0.2416,0.4000), vec2(0.2592,0.3570), vec2(0.2004,0.4000),
    vec2(0.3081,0.3619), vec2(0.2347,0.1907), vec2(0.2670,0.3668), vec2(0.2670,0.2582),
    vec2(0.4000,0.1803), vec2(0.4000,0.1592), vec2(0.4000,0.1500), vec2(0.4000,0.2558),
    vec2(0.4000,0.3723), vec2(0.2983,0.3815), vec2(0.2983,0.3815), vec2(0.4000,0.2248),
    vec2(0.4000,0.2248), vec2(0.4000,0.3518), vec2(0.3660,0.4000), vec2(0.3708,0.4000),
    vec2(0.4000,0.2507), vec2(0.4000,0.3958), vec2(0.4000,0.2814), vec2(0.2681,0.4000),
    vec2(0.3130,0.2788), vec2(0.4000,0.1959), vec2(0.4000,0.3231), vec2(0.3473,0.4000),
    vec2(0.2543,0.1247), vec2(0.1272,0.3521));
#define POINT_BASE 514
uniform usampler2D uData;   // glyph chunks + points
uniform vec2  uRes;         // canvas size, device px
uniform float uRef;         // px spanned by 1.0 uv
uniform float uTime, uSymbolRatio, uSymSpeed, uGlitch, uGlitchChance, uDispersion, uMorph;
uniform int   uMaxHalf;     // spectral taps = 2*uMaxHalf+1 at most
uniform float uSpacing;     // extra space between cells, in cells
uniform float uGap;         // gap between tiles, cell units
uniform float uGridAmt, uLight, uRadius, uDitherPx;
uniform vec3  uPointer;     // x, y (device px), strength
uniform vec3  uPal[6+SYM_COUNT]; // bg, grid, plus, accent, number, letter, symbols...
out vec4 outColor;

#define CELL_SCALE 2.5
#define BLOCK      0.0714
#define SDF_R      0.2


float cubicInOut(float t){
    float u = 2.0*t-2.0;
    return t < 0.5 ? 4.0*t*t*t : 0.5*u*u*u+1.0;
}
float Hash21(vec2 p){
    p = fract(p*vec2(234.56,789.34));
    p += dot(p,p+34.56);
    return fract(p.x+p.y);
}
float hash11(float x){
    x = fract(x*0.1031);
    x *= x+33.33;
    x *= x+x;
    return fract(x);
}
float box(vec2 p, vec2 s){ return max(abs(p.x)-s.x, abs(p.y)-s.y); }

float blockGlyph(vec2 p, int ch){
    uint bits = FONT[ch];
    float d = 10.0;
    for(int i = 0; i < 15; i++){
        uint k = (bits >> (2*i)) & 3u;
        if(k == 0u) continue;
        vec2 q = p - vec2(float(i%3-1), float(2-i/3))*(BLOCK*2.0);
        float b = box(q, vec2(BLOCK-0.001));
        if(k > 1u) b = max(b, (k == 2u ? q.y-q.x : q.x-q.y)*0.70710678);
        d = min(d,b);
    }
    return d;
}

uint word(int i){ return texelFetch(uData, ivec2(i & 255, i >> 8), 0).r; }

vec2 symPoint(int i){
    uint v = word(POINT_BASE + i);
    return vec2(float(v & 0xFFFFu), float(v >> 16))/65535.0 - 0.5;
}

float symbolGlyph(vec2 p, int s){
    if(any(greaterThan(abs(p)-symHalf[s], vec2(SDF_R)))) return SDF_R;

    float d = SDF_R*SDF_R;
    int wn = 0;
    int end = symChunk[s+1];
    for(int c = symChunk[s]; c < end; c++){
        uint bb = word(2*c+1);
        vec2 lo = vec2(float(bb & 255u),         float((bb >> 8) & 255u))/255.0 - 0.5;
        vec2 hi = vec2(float((bb >> 16) & 255u), float(bb >> 24))/255.0 - 0.5;
        vec2 o = max(max(lo-p, p-hi), 0.0);
        bool ray = p.y >= lo.y && p.y <= hi.y && p.x <= hi.x;
        if(!ray && dot(o,o) >= d) continue;

        uint r = word(2*c);
        int first = int(r & 0xFFFFu);
        int n = int(r >> 16);
        vec2 a = symPoint(first);
        for(int i = 1; i <= n; i++){
            vec2 b = symPoint(first+i);
            vec2 e = b-a, w = p-a;
            vec2 h = w - e*clamp(dot(w,e)/max(dot(e,e),1e-12),0.0,1.0);
            d = min(d,dot(h,h));
            bool below = a.y <= p.y, above = b.y > p.y;
            float side = e.x*w.y - e.y*w.x;
            if(below && above && side > 0.0) wn++;
            else if(!below && !above && side < 0.0) wn--;
            a = b;
        }
    }
    return (wn != 0 ? -1.0 : 1.0)*sqrt(d);
}

// position inside the cell under uv (cell units), plus the cell id.
// scroll is divided by the pitch before wrapping so ids wrap seamlessly
vec2 cellLocal(vec2 uv, out vec2 id){
    float pitch = 1.0+uSpacing;
    vec2 p = (uv+1.0)*CELL_SCALE/pitch;
    p.y -= mod(uTime*0.5/pitch, 256.0);
    id = floor(p);
    id.y = mod(id.y, 256.0);
    return (fract(p)-0.5)*pitch;
}

// offset from the nearest of the 7x7 tiles
vec2 tileLocal(vec2 gv){
    float s = BLOCK*2.0;
    return gv - s*clamp(round(gv/s), -3.0, 3.0);
}

// signed distance of the glyph under uv, and its syntax colour
float glyphDist(vec2 uv, out vec3 ink){
    vec2 id;
    vec2 gv = cellLocal(uv, id);

    float n = Hash21(id)*36.0;
    bool sym = Hash21(id+17.31) < uSymbolRatio;
    bool digit = !sym && int(n) < 10;
    int a = int(n), b = a;
    float t = 0.0;
    if(sym){
        t = mod(uTime*uSymSpeed + Hash21(id+4.2)*float(SYM_COUNT), float(SYM_COUNT));
        a = int(t) % SYM_COUNT;
        b = (a+1)%SYM_COUNT;
    } else if(digit){
        t = mod(uTime*1.2 + n, 10.0);
        a = int(t) % 10;
        b = (a+1)%10;
    }
    float m = uMorph*cubicInOut(clamp(fract(t)/0.5,0.0,1.0));
    ink = sym ? mix(uPal[6+a], uPal[6+b], m) : uPal[digit ? 4 : 5];

    // one call site per glyph kind keeps the translated (HLSL/Metal) code small
    bool two = a != b && m > 0.0 && m < 1.0;
    int count = two ? 2 : 1;
    float d = 0.0;
    for(int j = 0; j < count; j++){
        int g = (j == 1 || m >= 1.0) ? b : a;
        float v = sym ? symbolGlyph(gv,g) : blockGlyph(gv,g);
        d += v*(two ? (j == 0 ? 1.0-m : m) : 1.0);
    }
    if(uGap > 0.0) d = max(d, box(tileLocal(gv), vec2(BLOCK-uGap)));
    return d;
}

float fill(float d, float px){ return clamp(0.5-d/px, 0.0, 1.0); }

vec3 compose(vec2 uv, float cover, vec3 ink){
    float cellPx = CELL_SCALE/uRef;
    vec2 id;
    vec2 q = tileLocal(cellLocal(uv, id));
    float sq = box(q, vec2(BLOCK));
    float diag = max((q.x-q.y)*0.70710678, sq);
    float hw = max(0.001, 0.5*cellPx);
    float line = fill(min(abs(sq),abs(diag))-hw, cellPx)*(0.001/hw);
    vec3 col = mix(uPal[0], ink, cover);
    col = mix(col, uPal[1], line*uGridAmt);

    vec2 p = vec2(uv.x, uv.y - mod(uTime*0.2, 0.4));
    p = mod(p,0.4)-0.2;
    float plus = min(box(p,vec2(0.001,0.02)), box(p,vec2(0.02,0.001)));
    return mix(col, uPal[2], fill(plus, 1.0/uRef)*uGridAmt);
}

vec3 spectrum(float t){ return clamp(1.5-abs(4.0*t-vec3(3.0,2.0,1.0)),0.0,1.0); }

// ordered dither threshold, 8x8 Bayer
float bayer2(vec2 a){ a = floor(a); return fract(a.x*0.5 + a.y*a.y*0.75); }
float bayer8(vec2 a){ return bayer2(0.25*a)*0.0625 + bayer2(0.5*a)*0.25 + bayer2(a); }

void main(){
    vec2 frag = gl_FragCoord.xy;
    float cellPx = CELL_SCALE/uRef;

    // hover: a disc that dissolves into chunky dithered pixels
    float hov = 0.0;
    bool dith = false;
    vec2 dp = vec2(0.0);
    if(uPointer.z > 0.001){
        hov = uPointer.z*(1.0-smoothstep(0.3*uRadius, uRadius, distance(frag, uPointer.xy)));
        dp = floor(frag/uDitherPx);
        dith = hov*1.6 > bayer8(dp+vec2(3.0,5.0)) + 0.0078;
        if(dith) frag = (dp+0.5)*uDitherPx;
    }
    vec2 uv = (frag-0.5*uRes)/uRef;

    float slot = mod(floor(uTime*6.0),1024.0);
    float amt = step(1.0-uGlitchChance,hash11(slot+0.5))*uGlitch;
    float bands = mix(6.0,24.0,hash11(slot+7.3));
    float band = floor(uv.y*bands);
    float torn = step(0.65,hash11(band*13.7+slot))*amt;
    uv.x += (hash11(band*5.1+slot*3.7)-0.5)*0.12*torn;

    if(dith){
        vec3 ink;
        float cover = fill(glyphDist(uv, ink), cellPx*uDitherPx);
        float th = bayer8(dp) + 0.0078;
        vec3 col = cover*0.92 > th ? ink : hov*hov*0.42 > th ? uPal[3] : uPal[0];
        outColor = vec4(col, 1.0);
        return;
    }

    float spread = uDispersion + 0.008*amt + 0.022*torn;
    int halfN = spread <= 0.0 ? 0 : amt <= 0.0 ? 1
              : clamp(int(spread*uRef/5.0)+2, 1, uMaxHalf);
    vec2 dir = spread*vec2(1.0,0.25);

    vec3 col = vec3(0.0), norm = vec3(0.0), ink0 = vec3(0.0);
    float cover0 = 0.0;
    bool flatArea = false;
    for(int k = 0; k <= 2*halfN; k++){
        int i = ((k+1)/2) * ((k & 1) == 1 ? -1 : 1);   // 0,-1,1,-2,2..
        float f = halfN == 0 ? 0.0 : float(i)/float(halfN);
        vec3 w = halfN == 0 ? vec3(1.0)
               : halfN == 1 ? vec3(i < 0, i == 0, i > 0)
               : spectrum(f*0.5+0.5);
        vec2 q = uv + f*dir;
        float cover = cover0;
        vec3 ink = ink0;
        if(k == 0 || !flatArea){
            float d = glyphDist(q, ink);
            cover = fill(d, cellPx);
            if(k == 0){
                cover0 = cover;
                ink0 = ink;
                flatArea = abs(d) > length(dir)*CELL_SCALE + cellPx;
            }
        }
        col += w*compose(q, cover, ink);
        norm += w;
    }
    col /= norm;

    // iridescent tint on inked parts of torn slices (works on light and dark)
    if(torn > 0.0){
        vec3 iri = 0.55+0.45*cos(6.2831*(uv.x*1.5+uv.y+uTime*0.5)+vec3(0.0,2.1,4.2));
        float amount = torn*clamp(length(col-uPal[0])*1.2, 0.0, 1.0);
        col = mix(col, iri*mix(1.2, 0.75, uLight), amount);
    }
    outColor = vec4(clamp(col,0.0,1.0), 1.0);
}
`;
const DATA = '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';

const BLUR_FRAG = `#version 300 es
precision highp float;
uniform sampler2D uTex; uniform vec2 uDst; uniform vec2 uTexel; uniform int uMode;
out vec4 o;
vec3 t(vec2 p){ return texture(uTex, p).rgb; }
void main(){
  vec2 uv = gl_FragCoord.xy/uDst, h = uTexel;
  if(uMode == 0){ o = vec4(t(uv), 1.0); return; }                 // copy
  if(uMode == 1){                                                  // dual Kawase down
    o = vec4((t(uv)*4.0 + t(uv-h) + t(uv+h) + t(uv+vec2(h.x,-h.y)) + t(uv-vec2(h.x,-h.y)))/8.0, 1.0); return; }
  vec3 c = t(uv+vec2(-2.0*h.x,0)) + t(uv+vec2(2.0*h.x,0)) + t(uv+vec2(0,2.0*h.y)) + t(uv+vec2(0,-2.0*h.y));
  c += 2.0*(t(uv+h) + t(uv-h) + t(uv+vec2(h.x,-h.y)) + t(uv-vec2(h.x,-h.y)));
  o = vec4(c/12.0, 1.0);                                           // up
}`;

const PANE_VERT = `#version 300 es
uniform vec4 uRect; uniform vec2 uRes; uniform float uDpr;
void main(){
  vec2 c = vec2(gl_VertexID & 1, (gl_VertexID >> 1) & 1)*2.0 - 1.0;
  vec2 p = uRect.xy + c*(uRect.zw + 48.0*uDpr);
  gl_Position = vec4(p/uRes*2.0 - 1.0, 0.0, 1.0);
}`;

const PANE_FRAG = `#version 300 es
precision highp float;
uniform sampler2D uSoft, uBlur;
uniform vec4 uRect;                       // centre, half size (px, y up)
uniform vec2 uRes, uLightPos;
uniform float uDpr, uRadius, uAlpha, uRefract, uDepth, uShadow;
uniform vec3 uTint;
out vec4 o;
float box(vec2 p){
  vec2 q = abs(p) - uRect.zw + uRadius;
  return length(max(q,0.0)) + min(max(q.x,q.y),0.0) - uRadius;
}
void main(){
  vec2 p = gl_FragCoord.xy - uRect.xy;
  float d = box(p);
  if(d > 0.5){                            // soft drop shadow
    float s = uShadow*exp(-max(box(p + vec2(0.0, 8.0*uDpr)),0.0)/(13.0*uDpr));
    o = vec4(0.0, 0.0, 0.0, s); return;
  }
  vec2 e = vec2(1.0, 0.0);
  vec2 n = normalize(vec2(box(p+e.xy)-box(p-e.xy), box(p+e.yx)-box(p-e.yx)) + 1e-5);
  float inside = -d;
  float bevel = clamp(1.0 - inside/uDepth, 0.0, 1.0);
  float bend = bevel*bevel*bevel;         // curved edge of the slab
  vec2 off = -n*bend*uRefract;

  // each wavelength bends differently: that is the prism rim
  vec3 col;
  for(int k = 0; k < 3; k++){
    vec2 uv = (gl_FragCoord.xy + off*(0.82 + 0.18*float(k)))/uRes;
    col[k] = mix(texture(uBlur, uv)[k], texture(uSoft, uv)[k], bend);
  }
  float l = dot(col, vec3(0.2126,0.7152,0.0722));
  col = mix(vec3(l), col, 1.3);
  col = mix(col, uTint, uAlpha*(1.0 - 0.4*bevel));
  col += 0.025*clamp(p.y/uRect.w, 0.0, 1.0);

  float rim = smoothstep(1.7*uDpr, 0.3*uDpr, inside);
  vec2 L = normalize(mix(vec2(-0.55,0.83), normalize(uLightPos - uRect.xy + 1e-3), 0.55));
  float lit = pow(abs(dot(n, L)), 4.0);
  vec3 spectrum = 0.6 + 0.4*cos(atan(n.y, n.x)*2.0 + vec3(0.0, 2.1, 4.2));
  col += rim*(0.07 + 0.45*lit)*mix(vec3(1.0), spectrum, 0.5);
  col += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898,78.233)))*43758.5453) - 0.5)/255.0;

  float a = clamp(0.5 - d, 0.0, 1.0);
  o = vec4(clamp(col,0.0,1.0)*a, a);
}`;

const UNIFORMS = ['uData','uRes','uRef','uTime','uSymbolRatio','uSymSpeed','uGlitch','uGlitchChance',
  'uDispersion','uMorph','uMaxHalf','uSpacing','uGap','uGridAmt','uLight','uRadius','uDitherPx',
  'uPointer','uPal'];
const PERIOD = 38400;

function words() {
  const s = atob(DATA), b = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
  const view = new DataView(b.buffer);
  const out = new Uint32Array(Math.ceil(b.length / 4 / 256) * 256);
  for (let i = 0; i < b.length / 4; i++) out[i] = view.getUint32(i * 4, true);
  return out;
}

const clamp = (v, a, b) => Math.max(a, Math.min(b, +v || 0));

function mount(options) {
  const o = Object.assign({}, DEFAULTS, options);
  const host = o.target || document.body;
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText = 'position:' + (o.target ? 'absolute' : 'fixed') +
    ';inset:0;width:100%;height:100%;display:block;z-index:-1;pointer-events:none';
  const restore = o.target ? { position: host.style.position, isolation: host.style.isolation } : null;
  if (o.target) {
    if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
    host.style.isolation = 'isolate';
  }
  host.prepend(canvas);
  const undo = () => { canvas.remove(); if (restore) Object.assign(host.style, restore); };

  const gl = canvas.getContext('webgl2', {
    alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' });
  if (!gl) { undo(); console.warn('symbols-bg: WebGL2 unavailable'); return null; }

  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const scheme = matchMedia('(prefers-color-scheme: light)');
  const listeners = new Set();
  let prog = null, loc = {}, raf = 0, poll = 0;
  let time = 1.3, last = 0, paused = false, visible = true, dead = false;
  let quality = 1, ceiling = 1, slow = 0, frames = 0, spent = 0, cssW = 0, cssH = 0;
  let zoom = clamp(o.zoom, 0.35, 3);
  let palette, goal, current;          // colours ease from palette to goal
  let lastDark = null, lastLight = null; // what toggleMode() returns to
  const ptr = { x: 0, y: 0, tx: 0, ty: 0, s: 0, ts: 0 };
  let glass = null, fx = null, sceneW = 0, sceneH = 0, sig = '', since = 0, lit = false;
  const light = { x: 0, y: 0 };

  function resolveTheme() {
    let t = o.theme, name = typeof t === 'string' ? t : 'custom';
    if (t === 'auto') t = name = scheme.matches ? o.lightTheme : o.darkTheme;
    if (typeof t === 'string') t = THEMES[t] || THEMES.dark;
    const bg = rgb(t.bg), fg = rgb(t.fg);
    return { name, data: t, bg, fg, accent: rgb(t.accent || t.fg), light: lum(bg) > 0.5 };
  }

  function retheme(instant) {
    current = resolveTheme();
    if (o.theme !== 'auto') { if (current.light) lastLight = o.theme; else lastDark = o.theme; }
    const { data, bg, fg, accent } = current;
    const tok = k => o.highlight && data.tokens && data.tokens[k] ? rgb(data.tokens[k]) : fg;
    const list = [
      data.grid ? rgb(data.grid) : mixc(bg, fg, 0.5), fg, accent, tok('number'), tok('letter'),
      ...SYMS.map(s => o.highlight && data.symbols && data.symbols[s] ? rgb(data.symbols[s]) : tok(classOf(s))),
    ];
    const k = clamp(o.intensity, 0, 1);
    goal = new Float32Array([bg, ...list.map(c => mixc(bg, c, k))].flat());
    if (instant || !palette) palette = goal.slice();
    listeners.forEach(fn => fn(info()));
  }
  const hex = c => '#' + c.map(v => Math.round(v * 255).toString(16).padStart(2, '0')).join('');
  const info = () => ({ theme: current.name, light: current.light,
    bg: hex(current.bg), fg: hex(current.fg), accent: hex(current.accent) });

  function build() {
    prog = null;
    const par = gl.getExtension('KHR_parallel_shader_compile');
    const p = gl.createProgram();
    const shaders = [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]].map(([type, src]) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s);
      return s;
    });
    gl.linkProgram(p);

    const finish = () => {
      if (dead || gl.isContextLost()) return;
      if (par && !gl.getProgramParameter(p, par.COMPLETION_STATUS_KHR)) {
        poll = requestAnimationFrame(finish); return;
      }
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
        console.warn('symbols-bg: shader failed\n' +
          (shaders.map(s => gl.getShaderInfoLog(s)).join('') || gl.getProgramInfoLog(p)));
        destroy(); return;
      }
      prog = p;
      fx = null; sig = '';
      gl.useProgram(p);
      for (const n of UNIFORMS) loc[n] = gl.getUniformLocation(p, n);
      const data = words();
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32UI, 256, data.length / 256, 0,
        gl.RED_INTEGER, gl.UNSIGNED_INT, data);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.uniform1i(loc.uData, 0);
      draw(); wake();
    };
    finish();
  }

  function resize() {
    const w = cssW || canvas.clientWidth, h = cssH || canvas.clientHeight;
    let s = Math.min(global.devicePixelRatio || 1, o.maxDpr);
    s = Math.min(s, Math.sqrt(o.maxPixels / Math.max(1, w * h)));
    if (!glass) s *= quality;   // with glass the panes stay sharp; only the scene is scaled
    const max = gl.getParameter(gl.MAX_RENDERBUFFER_SIZE);
    const W = Math.min(max, Math.max(1, Math.round(w * s)));
    const H = Math.min(max, Math.max(1, Math.round(h * s)));
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
    return s;
  }

  function program(vs, fs) {
    const p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.warn('symbols-bg glass:', gl.getShaderInfoLog(s));
    }
    gl.linkProgram(p);
    const u = {};
    for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) {
      const name = gl.getActiveUniform(p, i).name;
      u[name] = gl.getUniformLocation(p, name);
    }
    return { p, u, ok: gl.getProgramParameter(p, gl.LINK_STATUS) };
  }

  function target(w, h) {
    gl.activeTexture(gl.TEXTURE1);
    const tex = gl.createTexture(), fbo = gl.createFramebuffer();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w, h);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.activeTexture(gl.TEXTURE0);
    return { tex, fbo, w, h };
  }

  // scene -> 1/2 -> 1/4 -> 1/8 -> 1/16 and back up: a wide blur for very little fill
  function glassTargets(W, H) {
    if (!fx) fx = { blur: program(VERT, BLUR_FRAG), pane: program(PANE_VERT, PANE_FRAG) };
    if (fx.W === W && fx.H === H) return;
    const drop = t => { if (t) { gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fbo); } };
    [fx.scene, ...(fx.down || []), ...(fx.up || [])].forEach(drop);
    const at = i => target(Math.max(1, W >> i), Math.max(1, H >> i));
    fx.W = W; fx.H = H;
    fx.scene = target(W, H);
    fx.down = [at(1), at(2), at(3), at(4)];
    fx.up = [at(1), at(2), at(3)];
  }

  function pass(src, dst, mode) {
    const { u } = fx.blur;
    gl.bindFramebuffer(gl.FRAMEBUFFER, dst ? dst.fbo : null);
    const w = dst ? dst.w : canvas.width, h = dst ? dst.h : canvas.height;
    gl.viewport(0, 0, w, h);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, src.tex);
    gl.uniform1i(u.uTex, 1); gl.uniform1i(u.uMode, mode);
    gl.uniform2f(u.uDst, w, h); gl.uniform2f(u.uTexel, 0.5 / src.w * (mode === 1 ? 2 : 1), 0.5 / src.h * (mode === 1 ? 2 : 1));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.activeTexture(gl.TEXTURE0);
  }

  function renderScene() {
    const s = resize(), still = motion.matches;
    const useGlass = !!glass;
    let W = canvas.width, H = canvas.height;
    if (useGlass) {
      W = Math.max(1, Math.round(W * quality)); H = Math.max(1, Math.round(H * quality));
      glassTargets(W, H);
    }
    sceneW = W; sceneH = H;
    const ss = useGlass ? s * quality : s;
    const base = o.cellSize ? o.cellSize * 2.5 * ss : Math.min(H, W * 1.2);
    gl.useProgram(prog);
    gl.bindFramebuffer(gl.FRAMEBUFFER, useGlass ? fx.scene.fbo : null);
    gl.viewport(0, 0, W, H);
    gl.uniform2f(loc.uRes, W, H);
    gl.uniform1f(loc.uRef, base * zoom);
    gl.uniform1f(loc.uTime, time % PERIOD);
    gl.uniform1f(loc.uSymbolRatio, o.symbolRatio);
    gl.uniform1f(loc.uSymSpeed, o.symbolSpeed);
    gl.uniform1f(loc.uGlitch, still ? 0 : clamp(o.glitch, 0, 1));
    gl.uniform1f(loc.uGlitchChance, o.glitchChance);
    gl.uniform1f(loc.uDispersion, o.dispersion);
    gl.uniform1f(loc.uMorph, still ? 0 : 1);
    gl.uniform1i(loc.uMaxHalf, clamp((o.maxTaps - 1) >> 1, 1, 7));
    gl.uniform1f(loc.uSpacing, clamp(o.spacing, 0, 1));
    gl.uniform1f(loc.uGap, clamp(o.gap, 0, 1) * 0.035);
    gl.uniform1f(loc.uGridAmt, clamp(o.grid, 0, 1));
    gl.uniform1f(loc.uLight, current.light ? 1 : 0);
    gl.uniform1f(loc.uRadius, o.hoverRadius * ss);
    gl.uniform1f(loc.uDitherPx, Math.max(1, Math.round(o.ditherSize * ss)));
    const r = canvas.getBoundingClientRect();
    gl.uniform3f(loc.uPointer, (ptr.x - r.left) * W / (r.width || 1),
      H - (ptr.y - r.top) * H / (r.height || 1), ptr.s * clamp(o.hover, 0, 1));
    gl.uniform3fv(loc.uPal, palette);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (useGlass && fx.blur.ok) {
      gl.useProgram(fx.blur.p);
      let src = fx.scene;
      for (const d of fx.down) { pass(src, d, 1); src = d; }
      for (let i = 2; i >= 0; i--) { pass(src, fx.up[i], 2); src = fx.up[i]; }
    }
  }

  function present(panels) {
    if (!glass || !fx || !fx.blur.ok || !fx.pane.ok) return;
    gl.useProgram(fx.blur.p);
    pass(fx.scene, null, 0);
    const { p, u } = fx.pane, W = canvas.width, H = canvas.height;
    const s = W / (cssW || canvas.clientWidth || W);
    gl.useProgram(p);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, fx.down[0].tex);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, fx.up[0].tex);
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform1i(u.uSoft, 1); gl.uniform1i(u.uBlur, 2);
    gl.uniform2f(u.uRes, W, H); gl.uniform1f(u.uDpr, s);
    gl.uniform2f(u.uLightPos, light.x * s, H - light.y * s);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    for (const q of panels) {
      gl.uniform4f(u.uRect, (q.x + q.w / 2) * s, H - (q.y + q.h / 2) * s, q.w / 2 * s, q.h / 2 * s);
      gl.uniform1f(u.uRadius, Math.min(q.r, q.w / 2, q.h / 2) * s);
      gl.uniform1f(u.uAlpha, q.alpha);
      gl.uniform1f(u.uRefract, q.refract * s);
      gl.uniform1f(u.uDepth, q.depth * s);
      gl.uniform1f(u.uShadow, q.shadow);
      gl.uniform3fv(u.uTint, q.tint);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    gl.disable(gl.BLEND);
    for (const unit of [gl.TEXTURE1, gl.TEXTURE2]) { gl.activeTexture(unit); gl.bindTexture(gl.TEXTURE_2D, null); }
    gl.activeTexture(gl.TEXTURE0);
    if (!lit) { lit = true; glass.onState && glass.onState(true); }
  }

  // geometry is read every frame so panes follow resizers, dialogs and layout changes
  function measure() {
    const r = canvas.getBoundingClientRect();
    const list = glass.panels().map(q => Object.assign({}, q, { x: q.x - r.left, y: q.y - r.top }));
    const key = list.map(q => [q.x, q.y, q.w, q.h, q.r, q.alpha, ...q.tint].map(v => Math.round(v * 20)).join()).join(';')
      + '|' + Math.round(light.x / 6) + ',' + Math.round(light.y / 6);
    return { list, key };
  }

  function draw() {
    if (!prog || gl.isContextLost()) return;
    renderScene();
    if (glass) { const m = measure(); sig = m.key; present(m.list); }
  }

  // move zoom, colours and pointer towards their targets; true while still moving
  function ease(dt) {
    const k = 1 - Math.exp(-dt / 90);
    let busy = false;
    const step = (v, to, eps) => {
      if (Math.abs(to - v) < eps) return to;
      busy = true;
      return v + (to - v) * k;
    };
    zoom = step(zoom, clamp(o.zoom, 0.35, 3), 0.002);
    for (let i = 0; i < goal.length; i++) palette[i] = step(palette[i], goal[i], 0.004);
    ptr.x = step(ptr.x, ptr.tx, 0.5); ptr.y = step(ptr.y, ptr.ty, 0.5);
    ptr.s = step(ptr.s, ptr.ts, 0.005);
    return busy;
  }

  function adapt(dt) {
    spent += dt;
    if (++frames < 45) return;
    const late = spent / frames > 25;
    if (late && quality > 0.5) { ceiling = quality - 0.05; quality = Math.max(0.5, quality * 0.85); slow = 0; }
    else if (!late && ++slow >= 6 && quality < ceiling) { quality = Math.min(ceiling, quality + 0.05); slow = 0; }
    frames = spent = 0;
  }

  // one loop: scene redraws at o.fps, panes redraw whenever their geometry changes
  function tick(now) {
    raf = 0;
    if (dead || !prog || !visible || document.hidden || gl.isContextLost()) return;
    const dt = last ? Math.min(now - last, 100) : 1000 / 60;
    last = now;
    const animate = !paused && !motion.matches;
    const busy = ease(dt);
    since += dt;
    const due = busy || (animate && since >= 1000 / o.fps - 4);
    if (animate && o.adaptive && dt < 90) adapt(dt);
    if (due) {
      if (animate) time += Math.min(since, 100) / 1000 * o.speed;
      since = 0;
      renderScene();
    }
    if (glass) {
      const m = measure();
      if (due || m.key !== sig) { sig = m.key; present(m.list); }
    }
    if (animate || busy || glass) raf = requestAnimationFrame(tick);
    else last = 0;
  }
  function wake() { if (!raf && !dead && prog) raf = requestAnimationFrame(tick); }

  const area = o.target || global;
  const move = e => {
    light.x = e.clientX; light.y = e.clientY;
    if (glass) wake();
    if (!o.hover) return;
    if (ptr.s < 0.01) { ptr.x = e.clientX; ptr.y = e.clientY; }
    ptr.tx = e.clientX; ptr.ty = e.clientY; ptr.ts = 1; wake();
  };
  const leave = () => { ptr.ts = 0; wake(); };
  const up = e => { if (e.pointerType !== 'mouse') leave(); };
  const out = e => { if (o.target || !e.relatedTarget) leave(); };
  area.addEventListener('pointermove', move, { passive: true });
  area.addEventListener('pointerdown', move, { passive: true });
  area.addEventListener('pointerup', up);
  area.addEventListener('pointercancel', leave);
  (o.target || document.documentElement).addEventListener(o.target ? 'pointerleave' : 'pointerout', out);

  const ro = new ResizeObserver(([e]) => {
    cssW = e.contentRect.width; cssH = e.contentRect.height;
    draw();
  });
  ro.observe(canvas);
  const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; last = 0; wake(); });
  io.observe(canvas);
  const onMotion = () => { draw(); wake(); };
  const onScheme = () => { if (o.theme === 'auto') { retheme(); wake(); } };
  const onHidden = () => { last = 0; wake(); };
  motion.addEventListener('change', onMotion);
  scheme.addEventListener('change', onScheme);
  document.addEventListener('visibilitychange', onHidden);
  canvas.addEventListener('webglcontextlost', e => {
    e.preventDefault(); prog = null; lit = false; glass && glass.onState && glass.onState(false); cancelAnimationFrame(raf); cancelAnimationFrame(poll); raf = 0;
  });
  canvas.addEventListener('webglcontextrestored', build);

  function destroy() {
    if (dead) return;
    dead = true;
    glass && glass.onState && glass.onState(false);
    cancelAnimationFrame(raf); cancelAnimationFrame(poll);
    ro.disconnect(); io.disconnect();
    area.removeEventListener('pointermove', move);
    area.removeEventListener('pointerdown', move);
    area.removeEventListener('pointerup', up);
    area.removeEventListener('pointercancel', leave);
    (o.target || document.documentElement).removeEventListener(o.target ? 'pointerleave' : 'pointerout', out);
    motion.removeEventListener('change', onMotion);
    scheme.removeEventListener('change', onScheme);
    document.removeEventListener('visibilitychange', onHidden);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    undo();
  }

  const api = {
    canvas,
    setGlass(g) { glass = g; sig = ''; lit = false; last = 0; draw(); wake(); },
    redraw() { draw(); wake(); },
    destroy,
    pause() { paused = true; },
    resume() { paused = false; last = 0; wake(); },
    set(next) {
      // legacy colour options override the current theme
      if (next.background || next.foreground) {
        const t = current.data;
        next = Object.assign({ theme: Object.assign({}, t, {
          bg: next.background || t.bg, fg: next.foreground || t.fg }) }, next);
      }
      Object.assign(o, next, { target: o.target });
      o.zoom = clamp(o.zoom, 0.35, 3);
      if (['theme', 'darkTheme', 'lightTheme', 'highlight', 'intensity'].some(k => k in next)) retheme();
      wake();
    },
    toggleMode() { api.set({ theme: current.light ? lastDark || o.darkTheme : lastLight || o.lightTheme }); },
    subscribe(fn) { listeners.add(fn); fn(info()); return () => listeners.delete(fn); },
    renderAt(t) {   // jump to a time and draw immediately, with all easing finished
      time = t; zoom = clamp(o.zoom, 0.35, 3); palette = goal.slice(); draw();
    },
    get options() { return Object.assign({}, o); },
    get paused() { return paused; },
    get quality() { return quality; },
  };

  retheme(true);
  if (o.background || o.foreground) api.set({ background: o.background, foreground: o.foreground });
  build();
  return api;
}

global.SymbolsBackground = {
  mount, fromVSCode, themes: THEMES, symbols: SYMS.slice(), tokens: TOKENS.slice(),
  registerTheme(name, t) { THEMES[name] = t; },
};
})(window);
