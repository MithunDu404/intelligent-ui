// The sky's dust and the start page's dust, drawn off the main thread (sky.worker.ts), or on it where a browser can't hand a canvas to a worker.
// The page's CSS animated each mote as its own element: Chrome then restyled all of them on every frame, most of a core while nothing happened.

export type Paper = OffscreenCanvas | HTMLCanvasElement;
export interface Ink { dust: string; mote: string; edge: string; glow: string; speck: string; speckGlow: number; speckBokeh: number; haze: [string, string]; hazeA: number; beam: number }
export type Note =
  | { kind: "ink"; ink: Ink }
  | { kind: "sky"; far?: Paper; near?: Paper; still: boolean }
  | { kind: "sky-size"; w: number; h: number; dpr: number; narrow: boolean }
  | { kind: "dust"; canvas?: Paper; still: boolean }
  | { kind: "dust-size"; w: number; h: number; dpr: number }
  | { kind: "dust-point"; x: number; y: number }
  | { kind: "dust-level"; level: number }
  | { kind: "dust-stop" };

type Ctx = OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;
const ctxOf = (p: Paper) => p.getContext("2d") as Ctx;
const blank = (size: number): Paper => typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(size, size) : Object.assign(document.createElement("canvas"), { width: size, height: size });
const tick: (f: (now: number) => void) => void = typeof requestAnimationFrame === "function" ? (f) => requestAnimationFrame(f) : (f) => setTimeout(() => f(performance.now()), 16);

let ink: Ink | undefined;

/* ---------- The sky's motes ---------- */

interface Mote { x: number; y: number; size: number; alpha: number; rise: number; delay: number; blink: number; blinkAt: number; drift: number }

/** The same dust on every visit: a fixed seed. */
function motes(count: number, size: [number, number], rise: [number, number], seed: number): Mote[] {
  let s = seed;
  const r = () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
  return Array.from({ length: count }, () => ({
    x: r() * 100, y: r() * 100, size: size[0] + r() * r() * (size[1] - size[0]), alpha: 0.2 + r() * 0.7,
    rise: rise[0] + r() * (rise[1] - rise[0]), delay: -r() * 90, blink: 3 + r() * 5, blinkAt: -r() * 6, drift: (r() - 0.5) * 60,
  }));
}
const FAR = motes(110, [0.5, 1.3], [70, 120], 11);
const NEAR = motes(40, [1, 2.4], [35, 60], 29);
const RISE = 160;   // px a mote climbs before it starts again
// The fastest mote climbs 160px in 35s, under 0.16px a frame at 30 a second, and its twinkle changes by at most 2.4% of its light:
// drawing more often shows nothing more, but costs the GPU a whole new sky behind every pane of glass.
const SKY_EVERY = 1000 / 30;

/** CSS `ease-in-out`, cubic-bezier(0.42, 0, 0.58, 1), as a table. */
const EASE = (() => {
  const n = 512, out = new Float32Array(n + 1), bx = (t: number) => 3 * (1 - t) * (1 - t) * t * 0.42 + 3 * (1 - t) * t * t * 0.58 + t * t * t;
  for (let i = 0, t = 0; i <= n; i++) {
    const x = i / n;
    for (let k = 0; k < 8; k++) { const d = 3 * (1 - t) * (1 - t) * 0.42 + 6 * (1 - t) * t * (0.58 - 0.42) + 3 * t * t * (1 - 0.58); t -= (bx(t) - x) / (d || 1); t = Math.min(1, Math.max(0, t)); }
    out[i] = 3 * (1 - t) * t * t + t * t * t;
  }
  return (x: number) => out[Math.round(x * n)];
})();

/** As the old keyframes had it: `rise` climbs `RISE` px and drifts `drift` px, linearly, then starts again; `twinkle` dims to a fifth at half time. */
function place(m: Mote, t: number) {
  const f = (((t - m.delay) / m.rise) % 1 + 1) % 1;
  const p = (((t - m.blinkAt) / m.blink) % 1 + 1) % 1;
  const light = p < 0.5 ? 1 - 0.8 * EASE(p * 2) : 0.2 + 0.8 * EASE(p * 2 - 1);
  return { dx: m.drift * f, dy: -RISE * f, a: m.alpha * light };
}

const sky = { far: undefined as Paper | undefined, near: undefined as Paper | undefined, still: false, w: 0, h: 0, dpr: 1, narrow: false, on: false, last: -1e9, sprites: [] as Paper[], glows: [] as Paper[] };

/* The haze and the light theme's sunbeams, as the old CSS had them: boxes in % of the layer, blurred, turning on ease-in-out keyframes. */
interface Glow { left: number; top: number; width: number; height: number; blur: number; period: number; delay: number; round: boolean; alpha: number; turn: number }
const HAZE: Glow[] = [
  { left: 6, top: 2, width: 52, height: 46, blur: 110, period: 34, delay: 0, round: true, alpha: 1, turn: 0 },
  { left: 48, top: 12, width: 44, height: 40, blur: 110, period: 40, delay: -12, round: true, alpha: 1, turn: 0 },
];
const BEAMS: Glow[] = [
  { left: 22, top: -12, width: 14, height: 120, blur: 18, period: 18, delay: 0, round: false, alpha: 0.7, turn: 20 },
  { left: 44, top: -12, width: 8, height: 120, blur: 18, period: 21, delay: -6, round: false, alpha: 0.6, turn: 16 },
  { left: 62, top: -12, width: 18, height: 120, blur: 18, period: 25, delay: -11, round: false, alpha: 0.55, turn: 22 },
];
// A blur leaves nothing finer than itself, so a glow is drawn small and stretched: a quarter of the size for the haze, half for a beam.
const glowScale = (g: Glow) => g.blur > 50 ? 0.25 : 0.5;

/** How far a glow is through its keyframe at 50%: 0 at the ends, 1 halfway, each half eased in and out. */
function swing(g: Glow, t: number) {
  const p = (((t - g.delay) / g.period) % 1 + 1) % 1;
  return p < 0.5 ? EASE(p * 2) : 1 - EASE(p * 2 - 1);
}

/** A glow's box, blurred once. The shape is drawn off the canvas and only its shadow falls on it: the one blur every browser draws on a canvas. */
function glowSprite(g: Glow, color: string): Paper {
  const k = glowScale(g) * sky.dpr, w = g.width / 100 * sky.w, h = g.height / 100 * sky.h, pad = g.blur * 3;
  const c = blank(1), cw = Math.ceil((w + pad * 2) * k), ch = Math.ceil((h + pad * 2) * k);
  c.width = cw; c.height = ch;
  const x = ctxOf(c), away = cw + 10;
  x.shadowBlur = g.blur * 2 * k; x.shadowOffsetX = away; x.shadowColor = "#000";
  if (g.round) {
    x.shadowColor = color; x.fillStyle = color;
    x.beginPath(); x.ellipse(pad * k - away + w * k / 2, pad * k + h * k / 2, w * k / 2, h * k / 2, 0, 0, Math.PI * 2); x.fill();
  } else {
    // a white light fading out by 70% of its height; a shadow can't carry a gradient, so the blurred shape is a white mask for one
    x.shadowColor = "#fff"; x.fillStyle = "#fff"; x.fillRect(pad * k - away, pad * k, w * k, h * k);
    x.shadowColor = "transparent"; x.shadowBlur = 0; x.shadowOffsetX = 0;
    x.globalCompositeOperation = "source-in";
    const fade = x.createLinearGradient(0, pad * k, 0, pad * k + h * k);
    fade.addColorStop(0, "rgb(255 255 255 / 0.95)"); fade.addColorStop(0.7, "rgb(255 255 255 / 0)"); fade.addColorStop(1, "rgb(255 255 255 / 0)");
    x.fillStyle = fade; x.fillRect(0, 0, cw, ch);
  }
  return c;
}
function glows() {
  if (!ink || !sky.w) return;
  sky.glows = [...HAZE.map((g, i) => glowSprite(g, ink!.haze[i])), ...(ink.beam > 0 ? BEAMS.map((g) => glowSprite(g, "#fff")) : [])];
}

function drawGlows(c: Ctx, t: number) {
  if (!ink) return;
  const { w, h, dpr } = sky;
  [...HAZE, ...(ink.beam > 0 ? BEAMS : [])].forEach((g, i) => {
    const s = sky.glows[i];
    if (!s) return;
    const a = sky.still ? 0 : swing(g, t), k = glowScale(g) * dpr, bw = g.width / 100 * w, bh = g.height / 100 * h, x0 = g.left / 100 * w, y0 = g.top / 100 * h;
    if (g.round) {   // haze: translate(4%, 3%) scale(1.12) about its middle, at --haze-a
      const sc = 1 + 0.12 * a, cx = x0 + bw / 2 + 0.04 * bw * a, cy = y0 + bh / 2 + 0.03 * bh * a;
      c.globalAlpha = ink!.hazeA;
      c.setTransform(dpr * sc / k, 0, 0, dpr * sc / k, cx * dpr, cy * dpr);
    } else {   // a beam: turned about its top middle, swaying 40px and dimming to 55%
      const r = g.turn * Math.PI / 180, cos = Math.cos(r), sin = Math.sin(r), ox = x0 + bw / 2 + 40 * a, oy = y0;
      c.globalAlpha = ink!.beam * g.alpha * (1 - 0.45 * a);
      c.setTransform(cos * dpr / k, sin * dpr / k, -sin * dpr / k, cos * dpr / k, ox * dpr, oy * dpr);
      c.translate(0, s.height / 2 - g.blur * 3 * k);
    }
    c.drawImage(s, -s.width / 2, -s.height / 2);
  });
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.globalAlpha = 1;
}

/** The radius a mote is drawn at. Chrome drew a CSS mote under about 1.3px with whole device pixels, some 1.6 pixels of light whatever its size:
 * a disc 1.45 device pixels across gives the same, so the sky keeps its old brightness. */
const dot = (size: number, dpr: number) => Math.max(size, 1.45 / dpr) / 2;

/** A near mote with its rim and glow, drawn once: a white dot, a 0.5px edge and a glow as wide as three of it, as the old box-shadow had them. */
function sprites() {
  if (!ink) return;
  const dpr = sky.dpr;
  sky.sprites = NEAR.map((m) => {
    const half = m.size / 2 + m.size * 3 + 1, px = Math.ceil(half * 2 * dpr);
    const c = blank(px), g = ctxOf(c);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const at = px / dpr / 2, r = dot(m.size, dpr);
    g.shadowColor = ink!.glow; g.shadowBlur = m.size * 3 * dpr;
    g.fillStyle = ink!.mote; g.beginPath(); g.arc(at, at, r, 0, Math.PI * 2); g.fill();
    g.shadowColor = "transparent"; g.shadowBlur = 0;
    g.fillStyle = ink!.edge; g.beginPath(); g.arc(at, at, r + 0.5, 0, Math.PI * 2); g.fill();
    g.fillStyle = ink!.mote; g.beginPath(); g.arc(at, at, r, 0, Math.PI * 2); g.fill();
    return c;
  });
}

function drawSky(now: number) {
  if (!ink || !sky.far || !sky.near || !sky.w) return;
  const t = sky.still ? 0 : now / 1000, { w, h, dpr } = sky;
  const far = ctxOf(sky.far), near = ctxOf(sky.near);
  far.setTransform(dpr, 0, 0, dpr, 0, 0); far.clearRect(0, 0, w, h);
  drawGlows(far, t);
  far.fillStyle = ink.dust;
  FAR.forEach((m, i) => {
    if (sky.narrow && i % 2 === 0) return;   // a phone shows half of them
    const { dx, dy, a } = sky.still ? { dx: 0, dy: 0, a: m.alpha } : place(m, t), r = m.size / 2;
    far.globalAlpha = a; far.beginPath(); far.arc(m.x / 100 * w + r + dx, m.y / 100 * h + r + dy, dot(m.size, dpr), 0, Math.PI * 2); far.fill();
  });
  far.globalAlpha = 1;
  near.setTransform(1, 0, 0, 1, 0, 0); near.clearRect(0, 0, sky.near.width, sky.near.height);
  NEAR.forEach((m, i) => {
    if (sky.narrow && i % 2 === 1) return;
    const s = sky.sprites[i];
    if (!s) return;
    const { dx, dy, a } = sky.still ? { dx: 0, dy: 0, a: m.alpha } : place(m, t), r = m.size / 2;
    near.globalAlpha = a;
    near.drawImage(s, (m.x / 100 * w + r + dx) * dpr - s.width / 2, (m.y / 100 * h + r + dy) * dpr - s.height / 2);
  });
  near.globalAlpha = 1;
}

function skyLoop(now: number) {
  if (now - sky.last >= SKY_EVERY - 2) { sky.last = now; drawSky(now); }
  if (sky.still) { sky.on = false; return; }
  tick(skyLoop);
}
function startSky() { if (!sky.on && sky.far && sky.w && ink) { sky.on = true; tick(skyLoop); } else if (sky.still) drawSky(0); }

/* ---------- The start page's dust: fine dust that only shows where the pointer's light falls, and swirls in its wake. ---------- */

const LIGHT = 250;           // radius of the pool of light, in CSS pixels
const STILL_AFTER = 4000;    // ms without the pointer before the light drifts on its own

type Speck = { x: number; y: number; z: number; vx: number; vy: number; seed: number };

// A speck is drawn once and then copied, which is far cheaper than drawing a path for each one every frame.
function sprite(color: string, kind: "dot" | "bokeh" | "glow", size: number) {
  const c = blank(size), g = ctxOf(c), h = size / 2;
  const grad = g.createRadialGradient(h, h, 0, h, h, h);
  const stops: [number, number][] = kind === "dot" ? [[0, 1], [0.18, 0.9], [0.45, 0.18], [1, 0]]
    : kind === "bokeh" ? [[0, 0.2], [0.72, 0.28], [0.86, 0.42], [1, 0]]   // a soft disc with a faint rim, as a lens draws it
    : [[0, 1], [0.35, 0.35], [1, 0]];
  for (const [at, a] of stops) grad.addColorStop(at, `rgb(${color} / ${a})`);
  g.fillStyle = grad; g.fillRect(0, 0, size, size);
  return c;
}

const dust = {
  canvas: undefined as Paper | undefined, still: false, on: false, w: 0, h: 0, dpr: 1, specks: [] as Speck[], level: 0,
  colour: "", dot: undefined as Paper | undefined, bokeh: undefined as Paper | undefined, glow: undefined as Paper | undefined,
  aim: { x: 0, y: 0, at: -STILL_AFTER }, light: { x: 0, y: 0, vx: 0, vy: 0, on: 0 }, last: 0, placed: false,
};

function dustInk() {
  const c = ink?.speck || "255 255 255";
  if (c === dust.colour) return;
  dust.colour = c; dust.dot = sprite(c, "dot", 64); dust.bokeh = sprite(c, "bokeh", 64); dust.glow = sprite(c, "glow", 256);
}

function drawDust(now: number) {
  const { canvas, w, h, dpr, light, aim, specks } = dust;
  if (!canvas || !w || !dust.dot) return;
  const ctx = ctxOf(canvas), dot = dust.dot, bokeh = dust.bokeh!, glow = dust.glow!;
  const glowA = ink?.speckGlow ?? 0, bokehA = ink?.speckBokeh ?? 0;
  const dt = Math.min((now - dust.last) / 16.67, 3); dust.last = now;

  const wandering = now - aim.at > STILL_AFTER;
  const tx = wandering ? w * (0.5 + 0.3 * Math.sin(now / 9000)) : aim.x;
  const ty = wandering ? h * (0.24 + 0.09 * Math.sin(now / 4500)) : aim.y;
  light.vx += ((tx - light.x) * 0.09 - light.vx * 0.42) * dt;
  light.vy += ((ty - light.y) * 0.09 - light.vy * 0.42) * dt;
  light.x += light.vx * dt; light.y += light.vy * dt;
  light.on += ((wandering ? 0.75 : 1) - light.on) * 0.04 * dt;
  const speed = Math.min(Math.hypot(light.vx, light.vy), 40);

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  if (glowA > 0) {
    ctx.globalAlpha = glowA * light.on;
    ctx.drawImage(glow, light.x - LIGHT * 1.3, light.y - LIGHT * 1.3, LIGHT * 2.6, LIGHT * 2.6);
  }
  const stir = 1 + dust.level * 5, px = (light.x - w / 2) / w, py = (light.y - h / 2) / h, s = now * 0.00025, damp = Math.pow(0.95, dt);
  for (const p of specks) {
    // a slow current, so the dust meanders like air instead of rising in lines
    const fx = Math.sin(p.y * 0.006 + s + p.seed) * 0.05, fy = -0.07 - Math.cos(p.x * 0.005 - s * 1.3 + p.seed) * 0.04;
    const sx = p.x - px * 30 * p.z, sy = p.y - py * 18 * p.z;   // near specks shift more as the light moves: depth
    const dx = sx - light.x, dy = sy - light.y, d2 = dx * dx + dy * dy;
    const d = d2 < LIGHT * LIGHT ? Math.sqrt(d2) : LIGHT, near = 1 - d / LIGHT;
    if (near > 0 && speed > 0.5) {   // the moving light drags the air along and curls it round
      const k = near * near * (0.3 + p.z) * 0.02 * dt, inv = 1 / (d || 1);
      p.vx += (light.vx - dy * inv * speed * 0.4) * k;
      p.vy += (light.vy + dx * inv * speed * 0.4) * k;
    }
    p.vx *= damp; p.vy *= damp;
    if (!dust.still) { p.x += (p.vx + fx * stir) * dt; p.y += (p.vy + fy * (0.4 + p.z) * stir) * dt; }
    if (p.y < -10) { p.y = h + 10; p.x = Math.random() * w; } else if (p.y > h + 10) p.y = -10;
    if (p.x < -10) p.x = w + 10; else if (p.x > w + 10) p.x = -10;

    const lit = near * (0.35 + 0.65 * near) * light.on;
    const a = (0.04 + lit * 0.95) * (0.7 + 0.3 * Math.sin(now * 0.0016 + p.seed)) * (0.35 + 0.65 * p.z);
    if (a < 0.03) continue;
    const size = (1.6 + p.z * 4.2) * (1 + lit * 0.5);
    ctx.globalAlpha = a;
    const v = Math.hypot(p.vx, p.vy);
    if (v > 1.2) {   // a fast speck stretches into a short streak along its path
      const stretch = Math.min(v * 1.6, 9), c = p.vx / v, sn = p.vy / v;
      ctx.setTransform(c * dpr, sn * dpr, -sn * dpr, c * dpr, sx * dpr, sy * dpr);
      ctx.drawImage(dot, -size / 2 - stretch, -size / 2, size + stretch * 2, size);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    } else ctx.drawImage(dot, sx - size / 2, sy - size / 2, size, size);
    if (bokehA > 0 && lit > 0.45 && p.z > 0.6) {   // the nearest, best-lit specks fall out of focus
      const b = size * 3.4;
      ctx.globalAlpha = a * bokehA;
      ctx.drawImage(bokeh, sx - b / 2, sy - b / 2, b, b);
    }
  }
  ctx.globalAlpha = 1;
}

let run = 0;   // a loop belongs to one start, so a stop and a quick start never leave two running
function startDust() {
  if (dust.on || !dust.canvas || !dust.w || !ink) return;
  dust.on = true; dust.last = performance.now();
  const mine = ++run;
  const loop = (now: number) => {
    if (!dust.on || mine !== run) return;
    drawDust(now);
    if (dust.still) { dust.on = false; return; }
    tick(loop);
  };
  tick(loop);
}

/* ---------- Messages ---------- */

export function handle(n: Note) {
  switch (n.kind) {
    case "ink":
      ink = n.ink; sprites(); glows(); dustInk();
      startSky(); startDust();
      if (sky.still) drawSky(0);
      return;
    case "sky":
      if (n.far) sky.far = n.far;
      if (n.near) sky.near = n.near;
      sky.still = n.still; startSky();
      return;
    case "sky-size":
      sky.w = n.w; sky.h = n.h; sky.narrow = n.narrow;
      if (sky.far && sky.near) {
        for (const c of [sky.far, sky.near]) { c.width = Math.round(n.w * n.dpr); c.height = Math.round(n.h * n.dpr); }
        if (n.dpr !== sky.dpr || !sky.sprites.length) { sky.dpr = n.dpr; sprites(); }
        glows();
        drawSky(performance.now());
      }
      startSky();
      return;
    case "dust":
      if (n.canvas) dust.canvas = n.canvas;
      dust.still = n.still; startDust();
      return;
    case "dust-size": {
      const { w, h, dpr } = n;
      dust.w = w; dust.h = h; dust.dpr = dpr;
      if (dust.canvas) { dust.canvas.width = Math.round(w * dpr); dust.canvas.height = Math.round(h * dpr); }
      const count = Math.min(w < 640 ? 220 : 480, Math.round((w * h) / 1700));
      dust.specks = Array.from({ length: count }, () => ({ x: Math.random() * w, y: Math.random() * h, z: Math.pow(Math.random(), 1.6), vx: 0, vy: 0, seed: Math.random() * 1000 }));
      if (!dust.placed) { dust.placed = true; dust.light.x = w / 2; dust.light.y = h * 0.25; }
      if (dust.still) { dust.on = false; startDust(); } else startDust();
      return;
    }
    case "dust-point": dust.aim.x = n.x; dust.aim.y = n.y; dust.aim.at = performance.now(); return;
    case "dust-level": dust.level = n.level; return;
    case "dust-stop": dust.on = false; run++; dust.w = 0; dust.placed = false; return;
  }
}
