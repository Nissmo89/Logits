/*
 * symbols-bg.js — animated code-symbol background with prism glitch (WebGL2, no dependencies)
 *
 *   <script src="symbols-bg.js"></script>
 *   <script>SymbolsBackground.mount({ intensity: 0.5 });</script>
 *
 * mount(options) puts a fixed canvas behind the page. Give `target` to fill one element
 * instead. Note: an opaque background on <body> while <html> also has one will hide it.
 *
 * Glyph outlines: JetBrains Mono ExtraBold 2.242, SIL Open Font License 1.1.
 */
(function (global) {
'use strict';

const DEFAULTS = {
  target: null,         // element to fill; null = whole viewport
  intensity: 1,         // 0..1 foreground strength; ~0.4 behind body text
  background: '#000000',
  foreground: '#ffffff',
  speed: 1,             // global time multiplier
  cellSize: 0,          // CSS px per cell; 0 = scale with viewport
  symbolRatio: 0.45,    // share of cells showing programming symbols
  symbolSpeed: 1,       // symbol morphs per second
  glitch: 1,            // burst strength 0..1, 0 = off
  glitchChance: 0.22,   // share of 1/6 s slots that burst
  dispersion: 0.0006,   // constant colour fringe
  maxTaps: 11,          // spectral samples in a burst (3..15)
  fps: 60,
  maxDpr: 2,
  maxPixels: 3840 * 2160,
  adaptive: true,       // lower resolution if the GPU can't keep up
};

const VERT = `#version 300 es
void main(){ gl_Position = vec4(vec2((gl_VertexID & 1)*4 - 1, (gl_VertexID & 2)*2 - 1), 0.0, 1.0); }`;

const FRAG = `#version 300 es
precision highp float;
precision highp int;
precision highp usampler2D;

uniform usampler2D uData;   // glyph chunks + points
uniform vec2  uRes;         // canvas size, device px
uniform float uRef;         // px spanned by 1.0 uv
uniform float uTime, uSymbolRatio, uSymSpeed, uGlitch, uGlitchChance, uDispersion, uMorph;
uniform int   uMaxHalf;     // spectral taps = 2*uMaxHalf+1 at most
uniform vec3  uBg, uFg;
out vec4 outColor;

#define CELL_SCALE 2.5
#define BLOCK      0.0714
#define SDF_R      0.2

const uint FONT[36] = uint[36](
    0x34451446u, 0x0C104108u, 0x35076416u, 0x36416416u, 0x04D41042u, 0x35415056u,
    0x35455076u, 0x30410416u, 0x35455456u, 0x36415456u, 0x35455416u, 0x35475456u,
    0x35041076u, 0x35451445u, 0x3504D076u, 0x0104D076u, 0x35459076u, 0x11455462u,
    0x04104038u, 0x36410418u, 0x31455E62u, 0x35041042u, 0x1145176Au, 0x3145145Au,
    0x35451456u, 0x03075456u, 0x25451456u, 0x33475456u, 0x36415076u, 0x04104136u,
    0x1D451462u, 0x34451462u, 0x3F651462u, 0x11476462u, 0x04137462u, 0x35084C16u);
#define SYM_COUNT 30
const int symChunk[31] = int[31](
    0, 4, 18, 23, 36, 51, 53, 63, 72, 76, 79, 81, 84, 86, 89, 92,
    95, 97, 113, 115, 125, 129, 131, 151, 153, 165, 168, 184, 187, 193, 198);
const vec2 symHalf[30] = vec2[30](
    vec2(0.0880,0.3594), vec2(0.2416,0.4000), vec2(0.2592,0.3570), vec2(0.2004,0.4000),
    vec2(0.3081,0.3619), vec2(0.2347,0.1907), vec2(0.2670,0.3668), vec2(0.2670,0.2582),
    vec2(0.4000,0.1803), vec2(0.4000,0.1592), vec2(0.4000,0.1500), vec2(0.4000,0.2558),
    vec2(0.4000,0.3723), vec2(0.2983,0.3815), vec2(0.2983,0.3815), vec2(0.4000,0.2248),
    vec2(0.4000,0.2248), vec2(0.4000,0.3518), vec2(0.3660,0.4000), vec2(0.3708,0.4000),
    vec2(0.4000,0.2507), vec2(0.4000,0.3958), vec2(0.4000,0.2814), vec2(0.2681,0.4000),
    vec2(0.3130,0.2788), vec2(0.4000,0.1959), vec2(0.4000,0.3231), vec2(0.3473,0.4000),
    vec2(0.2543,0.1247), vec2(0.1272,0.3521));
#define POINT_BASE 396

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

vec2 cellSpace(vec2 uv){
    vec2 p = (uv+1.0)*CELL_SCALE;
    p.y -= mod(uTime*0.5, 256.0);
    return p;
}

float glyphDist(vec2 uv){
    vec2 p = cellSpace(uv);
    vec2 gv = fract(p)-0.5;
    vec2 id = floor(p);
    id.y = mod(id.y, 256.0);

    float n = Hash21(id)*36.0;
    bool sym = Hash21(id+17.31) < uSymbolRatio;
    int a = int(n), b = a;
    float t = 0.0;
    if(sym){
        t = mod(uTime*uSymSpeed + Hash21(id+4.2)*float(SYM_COUNT), float(SYM_COUNT));
        a = int(t) % SYM_COUNT;
        b = (a+1)%SYM_COUNT;
    } else if(a < 10){
        t = mod(uTime*1.2 + n, 10.0);
        a = int(t) % 10;
        b = (a+1)%10;
    }
    float m = uMorph*cubicInOut(clamp(fract(t)/0.5,0.0,1.0));

    // one call site per glyph kind keeps the translated (HLSL/Metal) code small
    bool two = a != b && m > 0.0 && m < 1.0;
    int count = two ? 2 : 1;
    float d = 0.0;
    for(int j = 0; j < count; j++){
        int g = (j == 1 || m >= 1.0) ? b : a;
        float v = sym ? symbolGlyph(gv,g) : blockGlyph(gv,g);
        d += v*(two ? (j == 0 ? 1.0-m : m) : 1.0);
    }
    return d;
}

float fill(float d, float px){ return clamp(0.5-d/px, 0.0, 1.0); }

float compose(vec2 uv, float cover){
    float cellPx = CELL_SCALE/uRef;
    vec2 gv = fract(cellSpace(uv))-0.5;
    float s = BLOCK*2.0;
    vec2 q = gv - s*clamp(round(gv/s), -3.0, 3.0);
    float sq = box(q, vec2(BLOCK));
    float diag = max((q.x-q.y)*0.70710678, sq);
    float hw = max(0.001, 0.5*cellPx);
    float line = fill(min(abs(sq),abs(diag))-hw, cellPx)*(0.001/hw);
    float col = mix(cover, 0.5, line);

    vec2 p = vec2(uv.x, uv.y - mod(uTime*0.2, 0.4));
    p = mod(p,0.4)-0.2;
    float plus = min(box(p,vec2(0.001,0.02)), box(p,vec2(0.02,0.001)));
    return mix(col, 1.0, fill(plus, 1.0/uRef));
}

vec3 spectrum(float t){ return clamp(1.5-abs(4.0*t-vec3(3.0,2.0,1.0)),0.0,1.0); }

void main(){
    vec2 uv = (gl_FragCoord.xy-0.5*uRes)/uRef;
    float cellPx = CELL_SCALE/uRef;

    float slot = mod(floor(uTime*6.0),1024.0);
    float amt = step(1.0-uGlitchChance,hash11(slot+0.5))*uGlitch;
    float bands = mix(6.0,24.0,hash11(slot+7.3));
    float band = floor(uv.y*bands);
    float torn = step(0.65,hash11(band*13.7+slot))*amt;
    uv.x += (hash11(band*5.1+slot*3.7)-0.5)*0.12*torn;

    float spread = uDispersion + 0.008*amt + 0.022*torn;
    int halfN = spread <= 0.0 ? 0 : amt <= 0.0 ? 1
              : clamp(int(spread*uRef/5.0)+2, 1, uMaxHalf);
    vec2 dir = spread*vec2(1.0,0.25);

    vec3 col = vec3(0.0), norm = vec3(0.0);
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
        if(k == 0 || !flatArea){
            float d = glyphDist(q);
            cover = fill(d, cellPx);
            if(k == 0){
                cover0 = cover;
                flatArea = abs(d) > length(dir)*CELL_SCALE + cellPx;
            }
        }
        col += w*compose(q, cover);
        norm += w;
    }
    col /= norm;

    if(torn > 0.0){
        vec3 iri = 0.55+0.45*cos(6.2831*(uv.x*1.5+uv.y+uTime*0.5)+vec3(0.0,2.1,4.2));
        col *= mix(vec3(1.0), iri*1.35, torn);
    }
    outColor = vec4(mix(uBg, uFg, clamp(col,0.0,1.0)), 1.0);
}
`;
const DATA = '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';

const UNIFORMS = ['uData','uRes','uRef','uTime','uSymbolRatio','uSymSpeed','uGlitch',
  'uGlitchChance','uDispersion','uMorph','uMaxHalf','uBg','uFg'];
const PERIOD = 38400;   // s; every animation in the shader repeats within this

function words() {
  const s = atob(DATA), b = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
  const view = new DataView(b.buffer);
  const out = new Uint32Array(Math.ceil(b.length / 4 / 256) * 256);
  for (let i = 0; i < b.length / 4; i++) out[i] = view.getUint32(i * 4, true);
  return out;
}

function rgb(hex) {
  let h = hex.replace('#', '');
  if (h.length === 3) h = h.replace(/./g, '$&$&');
  return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
}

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
  let prog = null, loc = {}, raf = 0, poll = 0;
  let time = 1.3, last = 0, paused = false, visible = true, dead = false;
  let quality = 1, ceiling = 1, slow = 0, frames = 0, spent = 0, cssW = 0, cssH = 0;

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
      // don't block the main thread while the driver is still compiling
      if (par && !gl.getProgramParameter(p, par.COMPLETION_STATUS_KHR)) {
        poll = requestAnimationFrame(finish); return;
      }
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
        console.warn('symbols-bg: shader failed\n' +
          (shaders.map(s => gl.getShaderInfoLog(s)).join('') || gl.getProgramInfoLog(p)));
        destroy(); return;
      }
      prog = p;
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
    s = Math.min(s, Math.sqrt(o.maxPixels / Math.max(1, w * h))) * quality;
    const max = gl.getParameter(gl.MAX_RENDERBUFFER_SIZE);
    const W = Math.min(max, Math.max(1, Math.round(w * s)));
    const H = Math.min(max, Math.max(1, Math.round(h * s)));
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
    return s;
  }

  function draw() {
    if (!prog || gl.isContextLost()) return;
    const s = resize(), W = canvas.width, H = canvas.height, still = motion.matches;
    const bg = rgb(o.background), fg = rgb(o.foreground);
    gl.viewport(0, 0, W, H);
    gl.uniform2f(loc.uRes, W, H);
    gl.uniform1f(loc.uRef, o.cellSize ? o.cellSize * 2.5 * s : Math.min(H, W * 1.2));
    gl.uniform1f(loc.uTime, time % PERIOD);
    gl.uniform1f(loc.uSymbolRatio, o.symbolRatio);
    gl.uniform1f(loc.uSymSpeed, o.symbolSpeed);
    gl.uniform1f(loc.uGlitch, still ? 0 : Math.max(0, Math.min(1, o.glitch)));
    gl.uniform1f(loc.uGlitchChance, o.glitchChance);
    gl.uniform1f(loc.uDispersion, o.dispersion);
    gl.uniform1f(loc.uMorph, still ? 0 : 1);   // reduced motion: whole glyphs only
    gl.uniform1i(loc.uMaxHalf, Math.max(1, Math.min(7, (o.maxTaps - 1) >> 1)));
    gl.uniform3fv(loc.uBg, bg);
    gl.uniform3fv(loc.uFg, fg.map((c, i) => bg[i] + (c - bg[i]) * o.intensity));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  // drop resolution when frames are consistently late, creep back when they're not
  function adapt(dt) {
    spent += dt;
    if (++frames < 45) return;
    const late = spent / frames > 1.35 * 1000 / Math.min(o.fps, 60);
    if (late && quality > 0.5) { ceiling = quality - 0.05; quality = Math.max(0.5, quality * 0.85); slow = 0; }
    else if (!late && ++slow >= 6 && quality < ceiling) { quality = Math.min(ceiling, quality + 0.05); slow = 0; }
    frames = spent = 0;
  }

  const running = () => !dead && !paused && visible && !document.hidden && !motion.matches && prog;

  function tick(now) {
    raf = 0;
    if (!running()) return;
    raf = requestAnimationFrame(tick);
    if (!last) { last = now; return; }
    const dt = now - last;
    if (dt < 1000 / o.fps - 2) return;
    last = now;
    time += Math.min(dt, 100) / 1000 * o.speed;
    if (o.adaptive && dt < 500) adapt(dt);
    draw();
  }

  function wake() {
    if (!raf && running()) { last = 0; frames = spent = 0; raf = requestAnimationFrame(tick); }
  }

  const ro = new ResizeObserver(([e]) => {
    cssW = e.contentRect.width; cssH = e.contentRect.height;
    draw();
  });
  ro.observe(canvas);
  const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; wake(); });
  io.observe(canvas);
  const onMotion = () => { draw(); wake(); };
  motion.addEventListener('change', onMotion);
  document.addEventListener('visibilitychange', wake);
  canvas.addEventListener('webglcontextlost', e => {
    e.preventDefault(); prog = null; cancelAnimationFrame(raf); cancelAnimationFrame(poll); raf = 0;
  });
  canvas.addEventListener('webglcontextrestored', build);

  function destroy() {
    if (dead) return;
    dead = true;
    cancelAnimationFrame(raf); cancelAnimationFrame(poll);
    ro.disconnect(); io.disconnect();
    motion.removeEventListener('change', onMotion);
    document.removeEventListener('visibilitychange', wake);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    undo();
  }

  build();
  return {
    canvas,
    destroy,
    pause() { paused = true; },
    resume() { paused = false; wake(); },
    set(next) { Object.assign(o, next, { target: o.target }); draw(); wake(); },
    renderAt(t) { time = t; draw(); },
    get quality() { return quality; },
  };
}

global.SymbolsBackground = { mount };
})(window);
