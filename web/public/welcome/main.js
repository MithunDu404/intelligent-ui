// The conductor: scroll moves the sun, the sun sets the colours, and each scene asks the dust for a shape.
"use strict";
{
const $ = (id) => document.getElementById(id);
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
const mix = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const tint = (h) => hex(h).map((v) => v / 255);
const FACE = '"Mona Sans", "Anek Devanagari", "Segoe UI", sans-serif', LOGO = '"Anek Devanagari", sans-serif';

/* ---------- the sky, from before dawn to night ---------- */
const sky = (horizon, low, high, top, sunC, sun, look, rest) => ({ stops: [horizon, low, high, top].flatMap(tint), sunC: tint(sunC), sun, look, ...rest });
const DARK = { dustC: tint("#ffeeda"), dustA: 0.85, solid: 0, glow: 1, night: 1, titleTop: tint("#fffaf2"), titleLow: tint("#ffd5b6") };
const BRIGHT = { dustC: tint("#4a3a2c"), dustA: 0.34, solid: 1, glow: 0, night: 0, titleTop: tint("#fffaf2"), titleLow: tint("#ffe2c4") };
// sun: across, up, strength, disc. look: height of the planet's edge, haze, light through a window, planet.
const SKY_AT = {
  before: sky("#75472f", "#2c4c57", "#0c2531", "#040a10", "#e89c66", [0.5, -0.86, 0.6, 0], [-0.6, 0.9, 0, 1], DARK),
  first: sky("#d3894e", "#8a6a56", "#1f5563", "#0a2633", "#e8a769", [0.3, -0.56, 0.75, 1], [-0.62, 1, 0, 1], { ...DARK, glow: 0.8 }),
  up: sky("#e8a968", "#cd986d", "#3f7f88", "#174a59", "#f0ba7c", [0.3, -0.34, 0.67, 1], [-0.86, 1, 0, 1], { ...DARK, night: 0.7, glow: 0.6 }),
  high: sky("#f8bd87", "#fad1a3", "#f5dfba", "#a5cfca", "#fccb98", [0.28, 0.16, 0.55, 1], [-1.5, 0.9, 0, 1], { ...BRIGHT, night: 0.15, solid: 0.6, dustA: 0.5 }),
  blaze: sky("#fff6e8", "#fff4e4", "#fbf1e2", "#f2eee4", "#fff0d8", [0.28, 0.62, 0.35, 0], [-2.3, 0.5, 0.3, 0], BRIGHT),
  day: sky("#f9eedd", "#f5efe4", "#eef0ec", "#e2eaeb", "#ffe9c8", [0.9, 1.3, 0.1, 0], [-2.4, 0.35, 1, 0], BRIGHT),
  gold: sky("#ecaa70", "#efc896", "#ebdbbd", "#a9c8c8", "#efb177", [0.62, 0.0, 0.38, 1], [-2.4, 0.9, 0.2, 0], { ...BRIGHT, dustC: tint("#7a3b1e") }),
  dusk: sky("#8d4c2f", "#5f4034", "#173d48", "#06161d", "#de8650", [-0.1, -1.15, 0.55, 0], [-2.0, 1, 0, 0], DARK),
  late: sky("#5a3d2f", "#25505a", "#0d2b36", "#050f15", "#e59c67", [-0.7, -1.1, 0.5, 0], [-2.0, 0.9, 0, 0], { ...DARK, dustA: 0.55 }),
  night: sky("#70442e", "#23424c", "#0a1f29", "#040a10", "#e5965d", [-0.45, -0.74, 0.55, 0], [-0.5, 0.8, 0, 1], DARK),
};
const between = (a, b, t) => Object.fromEntries(Object.keys(a).map((k) => [k, Array.isArray(a[k]) ? a[k].map((v, i) => mix(v, b[k][i], t)) : mix(a[k], b[k], t)]));

/* ---------- the page ---------- */
const scene = Object.fromEntries(["top", "dawn", "change", "kinds", "trust", "voice", "apps", "mine", "end"].map((id) => [id, { el: $(id) }]));
let W, H, aspect, wide, stage, kinds, sun = [];
const progress = (s, y) => clamp((y - s.top) / Math.max(1, s.height - H));
const gutter = () => parseFloat(getComputedStyle(scene.top.el).paddingLeft);
const inHero = () => scrollY < H * 0.42;
function measure() {
  W = document.documentElement.clientWidth; H = innerHeight; aspect = W / H; wide = W > 900;
  for (const s of Object.values(scene)) { const r = s.el.getBoundingClientRect(); s.top = r.top + scrollY; s.height = r.height; }
  const { dawn, change, trust, voice, apps, end } = scene, run = (s, p) => s.top + p * (s.height - H);
  sun = [[0, "before"], [H * 0.35, "before"], [run(dawn, 0.12), "first"], [run(dawn, 0.56), "up"], [run(dawn, 0.8), "high"], [run(dawn, 0.96), "blaze"], [run(change, 0.1), "day"],
    [trust.top - H * 0.75, "day"], [run(trust, 0.12), "gold"], [run(trust, 0.94), "gold"], [run(voice, 0.06), "dusk"], [run(voice, 0.96), "dusk"], [run(apps, 0.04), "late"], [end.top - H * 0.6, "late"], [end.top + end.height - H, "night"]];
  // the planet's edge stays above the words that stand on it
  const above = (el, from) => 1 - ((el.getBoundingClientRect().top + scrollY - from - 14) / H) * 2;
  const edges = { before: Math.max(-0.6, above(document.querySelector(".lead"), 0)), night: Math.max(-0.5, above(document.querySelector(".last"), end.top + end.height - H)) };
  for (const k in edges) SKY_AT[k].look[0] = edges[k];
}
function skyAt(y) {
  const i = Math.max(0, sun.findLastIndex(([at]) => at <= y));
  if (i >= sun.length - 1) return SKY_AT[sun.at(-1)[1]];
  const [[a, from], [b, to]] = [sun[i], sun[i + 1]];
  return from === to ? SKY_AT[from] : between(SKY_AT[from], SKY_AT[to], smooth(a, b, y));
}

/* ---------- what the dust knows ---------- */
const spot = { yaw: 0, rx: 0, push: 0 }, moves = calm ? 0 : 1;
const lifted = (c) => (c.y / H) * 2;
const ring2 = (a, r) => [Math.cos(a) * r, 0, Math.sin(a) * r];
const atom = (i) => ATOMS[i].slice(1).map((v) => v * MOL);
const KNOWS = {
  saturn: {
    ask: "How wide are Saturn’s rings?", chip: "Saturn’s rings", words: /saturn|ring|planet|space/i, said: "About 273,000 km from edge to edge, yet in most places only about 10 metres thick.",
    view: (t, c) => ({ mode: 2, scale: wide ? Math.min(0.42, aspect * 0.245) : Math.min(0.3, aspect * 0.4), front: 0.3, gain: 0.92, x: wide ? aspect * 0.25 : 0, y: (wide ? 0.25 : 0.2) + lifted(c), rx: 0.36 + spot.rx * 0.5, rz: -0.34 + spot.yaw * 0.25 }),
    labels: [[ring2(-0.16, 1.985), "Cassini Division", ""]], fixed: true,
  },
  globe: {
    ask: "Flights from Delhi", chip: "Flights", words: /delhi|flight|fly|globe|world|earth|map|country/i, said: "Nairobi is closest, at about 5,400 km. Sydney is the long one, nearly twice that.",
    view: (t, c) => ({ mode: 3, scale: wide ? 0.6 : Math.min(0.46, aspect * 0.8), front: 0.55, x: wide ? aspect * 0.2 : 0, y: (wide ? 0.24 : 0.16) + lifted(c), yaw: -1.5 + Math.sin(t * 0.16) * 0.22 * moves + spot.yaw, rx: 0.28 + spot.rx, beat: 0.34, rest: 0.5 }),
    labels: Object.entries(PLACES).map(([n, at]) => [onEarth(...at, 1.02), n, ""]),
  },
  dna: {
    ask: "Show me the double helix", chip: "DNA", words: /dna|helix|gene|cell|biolog/i, said: "Two strands wound around each other, about ten and a half pairs of bases to a turn.",
    view: (t, c) => ({ mode: 1, scale: wide ? 0.62 : 0.34, front: 0.12, gain: 1.15, x: wide ? aspect * 0.14 : 0, y: (wide ? 0.2 : 0.14) + lifted(c), yaw: t * 0.35 * moves + spot.yaw * 2, rx: 0.1 + spot.rx, rz: wide ? -1.2 : -1.08, beat: 0.12, rest: 0.75 }),
    labels: [],
  },
  caffeine: {
    ask: "What does caffeine look like?", chip: "Caffeine", words: /caffeine|coffee|tea|molecule|chem|atom/i, said: "Two rings that share a side, with four nitrogen atoms between them.",
    view: (t, c) => ({ mode: 1, scale: wide ? 0.56 : Math.min(0.42, aspect * 0.74), front: 0.42, gain: 0.95, x: wide ? aspect * 0.22 : 0, y: (wide ? 0.3 : 0.2) + lifted(c), yaw: Math.sin(t * 0.4) * 0.65 * moves + spot.yaw, rx: 0.12 + spot.rx, rz: 0.1 }),
    labels: [[atom(0), "Oxygen", ""], [atom(5), "Nitrogen", ""]],
  },
  ripple: {
    ask: "Plot sin(r) / r", chip: "sin(r) / r", words: /sin|cos|plot|graph|math|formula|wave|surface/i, said: "One at the centre, then rings of smaller and smaller waves.",
    view: (t, c) => ({ mode: 1, scale: wide ? 0.82 : Math.min(0.46, aspect * 0.72), front: 0.6, gain: 1.25, x: wide ? aspect * 0.2 : 0, y: (wide ? 0.26 : 0.16) + lifted(c), yaw: 0.5 + t * 0.12 * moves + spot.yaw, rx: 0.52 + spot.rx }),
    labels: [[[0, 0.68, 0], "1 at the centre", ""]],
  },
  music: {
    ask: "Twinkle, twinkle as sheet music", chip: "Sheet music", words: /twinkle|music|song|note|tune|sing|piano/i, said: "It jumps up a fifth between the first two words, then one step more.",
    view: (t, c) => ({ mode: 1, scale: wide ? aspect * 0.375 : aspect * 0.64, front: 9, gain: 0.95, x: wide ? aspect * 0.28 : 0, y: (wide ? 0.34 : 0.26) + lifted(c), yaw: Math.sin(t * 0.3) * 0.16 * moves + spot.yaw * 0.5, rx: spot.rx * 0.6, rz: 0.02, beat: 0.22, rest: 0.72 }),
    labels: TUNE.map(([, , word], k) => { const [x, y] = onStaff(noteAt(k)[0], 490); return [[x, y, staffBend(x)], word, "bare"]; }),
  },
};
const ORDER = Object.keys(KNOWS);

/* ---------- the headline, set to fill the width, as light between the dust ---------- */
const title = $("title"), TIGHT = -0.05;
const set = (g, weight, size, tight = TIGHT, face = FACE) => { g.font = `${weight} ${size}px ${face}`; g.letterSpacing = `${size * tight}px`; };
let showTitle = 0;
function setTitle() {
  const lines = W > 640 ? ["Get the picture."] : ["Get the", "picture."], room = W - 2 * gutter(), x = document.createElement("canvas").getContext("2d");
  set(x, 460, 100);
  const widest = Math.max(...lines.map((l) => x.measureText(l).width)) / 100 + TIGHT * -0.4;
  const size = Math.min(H * (W > 640 ? 0.36 : 0.19), room / widest), line = size * 0.9;
  title.textContent = lines.join("\n");
  title.style.cssText = `font-size:${size}px;line-height:${line}px;height:${line * lines.length}px`;
  const r = title.getBoundingClientRect(), pad = size * 0.3, d = stage.dpr;
  const rect = { x: r.left - pad, y: r.top + scrollY - pad, w: room + pad * 2, h: r.height + pad * 2 };
  const paint = (g, k, shade) => {
    g.setTransform(k, 0, 0, k, 0, 0); g.translate(pad - size * 0.045, pad); set(g, 460, size);
    const put = () => lines.forEach((l, i) => g.fillText(l, 0, line * (i + 0.86)));
    if (shade) { g.fillStyle = "#000"; g.shadowColor = "rgba(0,0,0,.95)"; g.shadowBlur = size * 0.16 * k; put(); g.shadowBlur = 0; }
    g.fillStyle = "#fff"; put();
  };
  const c = Object.assign(document.createElement("canvas"), { width: Math.round(rect.w * d), height: Math.round(rect.h * d) });
  paint(c.getContext("2d"), d, true);
  stage.setTitle(c, rect);
  const pic = fromPicture(Math.round(rect.w), Math.round(rect.h), (g) => paint(g, 1, false)), warm = [hex("#fffaf2"), hex("#ffc79c")];
  stage.add("title", { ...inPlace(stage, pic, rect, 1, (p) => ({ color: ramp(warm, p.y / rect.h), light: 0.75, size: 0.62 })), view: (t, c) => ({ mode: 0, y: lifted(c) }) });
}

/* ---------- asking ---------- */
const form = $("form"), box = $("ask"), answer = $("answer"), chips = $("chips"), tags = $("tags");
const hero = { want: "dust", shown: null, at: 0, wait: 0, auto: !calm, busy: false };
chips.innerHTML = ORDER.map((k) => `<button type="button" data-k="${k}" aria-pressed="false">${KNOWS[k].chip}</button>`).join("");
const pause = (ms) => new Promise((r) => setTimeout(r, calm ? 0 : ms));
const settled = async (name) => { while (!(stage.settled && stage.to.name === name) && inHero()) await new Promise(requestAnimationFrame); };
const busy = (on) => { hero.busy = on; form.classList.toggle("busy", on); };

function say(asked, said) {
  const words = (s, from) => s.split(" ").flatMap((w, i) => { const e = document.createElement("i"); e.textContent = w; e.style.setProperty("--n", from + i); return i ? [" ", e] : [e]; });
  answer.querySelector(".asked").replaceChildren(...words(asked, 0));
  answer.querySelector(".said").replaceChildren(...words(said, 4));
  answer.getBoundingClientRect();
  answer.classList.remove("off");
}
function wordsAsDust(text) {
  const r = box.getBoundingClientRect(), st = getComputedStyle(box), k = 2, color = hex("#fff4e2");
  const pic = fromPicture(Math.round(r.width * k), Math.round(r.height * k), (g) => {
    set(g, st.fontWeight, parseFloat(st.fontSize) * k, -0.012); g.fillStyle = "#fff"; g.textBaseline = "middle";
    g.fillText(text, 0, (r.height / 2 + 1) * k);
  });
  stage.add("words", { ...inPlace(stage, pic, { x: r.left, y: r.top }, k, () => ({ color, light: 0.9, size: 0.6 }), 5), view: () => ({ mode: 0 }) });
}
function spelled(text) {
  const g = document.createElement("canvas").getContext("2d");
  set(g, 500, 100, -0.04);
  const room = W * (wide ? 0.56 : 0.86), across = g.measureText(text).width / 100, size = Math.min(H * 0.2, room / across), w = Math.ceil(across * size) + 10, h = Math.ceil(size * 1.6);
  const pic = fromPicture(w, h, (x) => { set(x, 500, size, -0.04); x.fillStyle = "#fff"; x.fillText(text, 4, size * 1.05); });
  const left = wide ? W - gutter() - w : (W - w) / 2, warm = [hex("#fff6e6"), hex("#ffb37a")];
  stage.add("spelled", { ...inPlace(stage, pic, { x: left, y: H * (wide ? 0.34 : 0.38) - h / 2 }, 1, (p) => ({ color: ramp(warm, p.y / h), light: 0.8, size: 0.75 })), view: (t, c) => ({ mode: 0, y: lifted(c) }) });
}

let turnNo = 0;
async function ask(text, kind, typed) {
  const me = ++turnNo, stale = () => me !== turnNo, to = kind ?? "spelled";
  busy(true);
  answer.classList.add("off"); clearTags();
  for (const b of chips.children) b.setAttribute("aria-pressed", b.dataset.k === kind);
  hero.want = "dust"; stage.go("dust", 1.3);
  form.classList.remove("gone");
  if (!typed) {
    box.value = "";
    for (let i = 1; i <= text.length; i++) { box.value = text.slice(0, i); await pause(26 + Math.random() * 34); if (stale()) return; }
  }
  await settled("dust"); if (stale()) return;
  await pause(220); if (stale()) return;
  if (!inHero()) { busy(false); hero.wait = 0; return; }
  if (!kind) spelled(text);
  wordsAsDust(text);
  form.classList.add("gone");
  hero.want = to; hero.shown = kind;
  stage.burst("words", to, calm ? 0.001 : 2.5);
  await pause(1500); if (stale()) return;
  say(text, kind ? KNOWS[kind].said : "This page only has six answers ready, so the dust wrote yours instead. The app would draw it.");
  await settled(to); if (stale()) return;
  if (kind) showTags(kind);
  box.value = ""; form.classList.remove("gone");
  busy(false); hero.wait = 5.2;
}
const kindOf = (text) => ORDER.find((k) => KNOWS[k].words.test(text));
form.addEventListener("submit", (e) => {
  e.preventDefault();
  const text = box.value.trim();
  if (!text || !stage) { box.focus(); return; }
  hero.auto = false;
  ask(text, kindOf(text), true);
});
chips.addEventListener("click", (e) => { const k = e.target.dataset.k; if (k && stage) { hero.auto = false; ask(KNOWS[k].ask, k); } });
box.addEventListener("focus", () => {
  hero.auto = false;
  if (!hero.busy) return;
  turnNo++; busy(false); form.classList.remove("gone"); box.value = "";
});
for (const a of document.querySelectorAll(".open")) if (a.host !== location.host) a.target = "_blank";

/* ---------- names on the shapes ---------- */
let tagged = [];
function clearTags() {
  const old = tagged;
  tagged = [];
  for (const t of old) t.el.style.opacity = 0;
  setTimeout(() => old.forEach((t) => t.el.remove()), 500);
}
function showTags(kind) {
  clearTags();
  tagged = KNOWS[kind].labels.map(([at, text, side]) => { const el = document.createElement("span"); el.textContent = text; el.className = side; el.style.opacity = 0; tags.append(el); return { el, at, side, w: el.offsetWidth }; });
}
function moveTags() {
  const fixed = KNOWS[hero.shown]?.fixed;
  for (const { el, at, side, w } of tagged) {
    const p = stage.project(at, stage.seen, !fixed), x = side === "bare" ? p.x - w / 2 : side === "left" ? p.x - w - 38 : p.x + 38;
    el.style.transform = `translate(${x.toFixed(1)}px, ${(p.y + scrollY - 11).toFixed(1)}px)`;
    el.style.opacity = (p.depth > -0.05 || fixed || side === "bare") && x > 4 && x + w < W - 4 && stage.settled ? 1 : 0;
  }
}

/* ---------- turning and stirring ---------- */
const pointer = { x: 0, y: 0, tx: 0, ty: 0, lx: 0, ly: 0 }, turn = $("turn");
addEventListener("pointermove", (e) => {
  pointer.tx = (e.clientX / W) * 2 - 1; pointer.ty = 1 - (e.clientY / H) * 2;
  const [x, y] = [pointer.tx * aspect, pointer.ty], moved = Math.hypot(x - pointer.lx, y - pointer.ly);
  if (moved > 0.05 && !calm && stage) { stage.touch(x, y, Math.min(1, moved * 5)); pointer.lx = x; pointer.ly = y; }
}, { passive: true });
let held = null;
turn.addEventListener("pointerdown", (e) => { held = [e.clientX, e.clientY]; turn.setPointerCapture(e.pointerId); });
turn.addEventListener("pointermove", (e) => {
  if (!held) return;
  spot.yaw += ((e.clientX - held[0]) / W) * 6; spot.push = clamp(spot.push + ((e.clientY - held[1]) / H) * 2, -0.6, 0.6);
  held = [e.clientX, e.clientY]; hero.wait = Math.max(hero.wait, 4);
});
for (const end of ["pointerup", "pointercancel"]) turn.addEventListener(end, () => { held = null; });

/* ---------- sunrise words ---------- */
const sayEl = document.querySelector(".say"), sayText = sayEl.textContent;
sayEl.innerHTML = `<span class="sr">${sayText}</span>` + sayText.split(" ").map((w) => `<span class="w" aria-hidden="true">${w} </span>`).join("");
const sayWords = [...sayEl.querySelectorAll(".w")];
function drawDawn(p) {
  sayWords.forEach((w, i) => {
    const k = i / sayWords.length, t = calm ? 1 : smooth(k * 0.3, k * 0.3 + 0.14, p), out = smooth(0.66 + k * 0.06, 0.76 + k * 0.06, p);
    w.style.opacity = t * (1 - out);
    w.style.transform = calm ? "" : `translateY(${((1 - t) * 0.5 - out * 0.35).toFixed(3)}em)`;
  });
}

/* ---------- the chart ---------- */
$("asks").innerHTML = ASKS.map((a) => `<li>${a.say}: ${a.answer}</li>`).join("");
const chartEl = $("chart"), chart = makeChart(chartEl), typedEl = $("typed"), restEl = $("rest"), told = $("told");
let toldFor = -1;
function drawChange(p) {
  const n = ASKS.length, x = Math.min(n - 0.001, p * n), k = Math.floor(x), u = x - k, text = ASKS[k].say;
  const shown = calm ? text : text.slice(0, Math.round(text.length * clamp(u / 0.34)));
  if (typedEl.textContent !== shown || restEl.textContent.length !== text.length - shown.length) { typedEl.textContent = shown; restEl.textContent = text.slice(shown.length); }
  const fold = calm ? (u > 0.36 ? 1 : 0) : clamp((u - 0.38) / 0.4);
  if (k === 0) chart.draw(0, fold); else chart.draw(k - 1 + fold, 1);
  const now = u > 0.62 ? k : -1;
  if (now !== toldFor) { toldFor = now; told.classList.toggle("off", now < 0); if (now >= 0) told.textContent = ASKS[now].answer; }
}
chartEl.addEventListener("pointerover", (e) => {
  const g = e.target.closest(".mark");
  chartEl.classList.toggle("pointing", !!g);
  for (const m of chartEl.querySelectorAll(".mark")) m.classList.toggle("hit", m === g);
});
chartEl.addEventListener("pointerleave", () => chartEl.classList.remove("pointing"));

/* ---------- mountains ---------- */
const PEAKS = [
  { name: "Fuji", m: 3776, at: 0.08, wide: 0.15, bow: 1.35, rough: 0.12 }, { name: "Everest", m: 8849, at: 0.27, wide: 0.25, bow: 1, rough: 1, mine: true },
  { name: "Denali", m: 6190, at: 0.455, wide: 0.19, bow: 0.95, rough: 1 }, { name: "Kilimanjaro", m: 5895, at: 0.62, wide: 0.2, bow: 1.25, rough: 0.3, mine: true },
  { name: "Aconcagua", m: 6961, at: 0.785, wide: 0.2, bow: 0.98, rough: 1 }, { name: "Mont Blanc", m: 4806, at: 0.93, wide: 0.15, bow: 1, rough: 0.9, mine: true },
];
const range = $("range");
function ridge(p, i) {
  const NARROW = [0.1, 0.48, 0.66, 0.28, 0.8, 0.94], at = wide ? p.at : NARROW[i], r = rng(40 + i * 7), high = (p.m / 8849) * H * (wide ? 0.53 : 0.46), half = p.wide * W * (wide ? 0.78 : 0.95), n = 34, out = [];
  for (let k = -n; k <= n; k++) {
    const u = Math.abs(k) / n, jag = (r() - 0.5) * 0.11 * p.rough * Math.min(1, u * 7) * (1 - u);
    out.push([at * W + (k / n) * half, H - high * Math.max(0, (1 - u) ** p.bow + jag)]);
  }
  const top = out[n], cut = [top];
  for (let k = 1; k <= 15; k++) { const u = k / 15; cut.push([top[0] + (u * 0.1 + (r() - 0.42) * 0.17 * p.rough * (0.35 + u)) * half, top[1] + (H - top[1]) * u]); }
  return { all: out, lit: [...cut, ...out.slice(n).reverse()], top };
}
function setRange() {
  range.setAttribute("viewBox", `0 0 ${W} ${H}`);
  const shapes = PEAKS.map(ridge), line = (pts) => "M" + pts.map((q) => q.map((v) => v.toFixed(1)).join(" ")).join("L") + "Z";
  const tallFirst = PEAKS.map((_, i) => i).sort((a, b) => PEAKS[b].m - PEAKS[a].m);
  const shade = (id, stops) => `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1">${stops.map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`).join("")}</linearGradient>`;
  range.innerHTML = `<defs>${shade("shade", [[0, "#14333c"], [0.7, "#3d5a5c"], [1, "#b98560"]])}${shade("glow", [[0, "#ffd9a6"], [0.35, "#df8650"], [1, "#c48d60"]])}</defs>`
    + tallFirst.filter((i) => PEAKS[i].mine).map((i) => `<g class="solid"><path d="${line(shapes[i].all)}" fill="url(#shade)"/><path d="${line(shapes[i].lit)}" fill="url(#glow)"/></g>`).join("")
    + PEAKS.map((p, i) => { const [x, y] = shapes[i].top, at = clamp(x, 44, W - 44); return `<g class="${p.mine ? "" : "dusty"}"><text x="${at}" y="${y - 34}">${p.name}</text><text class="m" x="${at}" y="${y - 13}">${num(p.m)} m</text></g>`; }).join("");
  const pic = fromPicture(Math.round(W), Math.round(H), (g) => tallFirst.filter((i) => !PEAKS[i].mine).forEach((i) => {
    g.fillStyle = "rgb(0,0,0)"; g.fill(new Path2D(line(shapes[i].all)));
    g.fillStyle = "rgb(255,0,0)"; g.fill(new Path2D(line(shapes[i].lit)));
  }));
  const dark = [hex("#17343c"), hex("#4a5f5e"), hex("#a0745a")], warm = [hex("#c8602f"), hex("#b96539"), hex("#a36d4a")];
  stage.add("peaks", { ...inPlace(stage, pic, { x: 0, y: 0 }, 1, (p, rand) => ({ color: ramp(p.r > 100 ? warm : dark, (p.y / H - 0.5) * 1.6 + rand() * 0.15), light: 1, size: 0.6 + rand() * 0.45 })), view: (t, c) => ({ mode: 0, y: c.trust }) });
}
function drawTrust(enter) {
  const rise = smooth(0.25, 1, enter);
  for (const g of range.querySelectorAll(".solid")) g.style.transform = calm ? "" : `translateY(${((1 - rise) * 0.34 * H).toFixed(1)}px)`;
}

/* ---------- voice ---------- */
const TALK = [
  { you: true, from: 0.05, to: 0.2, text: "इस साल के signups दिखाओ", note: "You, in Hindi: show this year’s signups", lang: "hi" },
  { you: false, from: 0.25, to: 0.45, text: "March leads with 1,840. After that it slowly" },
  { you: true, from: 0.46, to: 0.62, text: "Wait, what happened in July?", note: "You, cutting in" },
  { you: false, from: 0.67, to: 0.9, text: "July fell to 240, the lowest month of the year." },
];
const talk = $("talk");
talk.innerHTML = TALK.map((l) => `<p class="${l.you ? "you" : "it"}"${l.lang ? ` lang="${l.lang}"` : ""}>${l.note ? `<small lang="en">${l.note}</small>` : ""}${l.text.split(" ").map((w) => `<span class="no">${w} </span>`).join("")}</p>`).join("");
const spoken = [...talk.children].map((el, i) => ({ ...TALK[i], el, words: [...el.querySelectorAll("span")] }));
const level = { you: 0, it: 0, toYou: 0, toIt: 0 };
function drawVoice(p) {
  level.toYou = level.toIt = 0;
  const now = spoken.findLastIndex((l) => p >= l.from);
  spoken.forEach((l, i) => {
    const u = clamp((p - l.from) / (l.to - l.from));
    l.words.forEach((w, k) => w.classList.toggle("no", !(i === now && (calm || k / l.words.length <= u))));
    l.el.classList.toggle("past", i !== now);
    if (i === now && u < 1) level[l.you ? "toYou" : "toIt"] = 1;
  });
}

/* ---------- connected apps ---------- */
const APPS = [["Expenses", "What did I spend this week?", false], ["Calendar", "Am I free on Friday?", false], ["Notes", "Add this to my trip notes", true], ["Shop orders", "Which orders haven’t shipped?", false], ["Smart home", "Turn the heater off", true], ["Your own app", "Anything your code can do"]];
const ADDRESS = "https://my-app.com/mcp", names = $("names"), wire = $("wire"), panels = [...$("panels").children], lookAt = panels.at(-1).children;
names.innerHTML = APPS.map(([n], i) => `<button type="button" data-i="${i}">${n}</button>`).join("");
const peek = { i: -1, from: 0 }, card = $("card"), done = $("done"), why = $("why"), WHY = why.textContent;
let onApp = 5, outFor = 0;
const pickApp = (e) => { const b = e.target.closest("button"); if (!b) return; peek.i = +b.dataset.i; peek.from = scrollY; };
for (const on of ["pointerover", "focusin", "click"]) names.addEventListener(on, pickApp);
names.addEventListener("pointerout", (e) => { if (e.pointerType === "mouse") peek.i = -1; });
names.addEventListener("focusout", () => { peek.i = -1; });
function answerCard(text) {
  card.hidden = !!text; done.hidden = !text; done.textContent = text;
  why.textContent = text ? "In the app you can also let a tool run at once, or switch it off." : WHY;
}
card.addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) { answerCard(b.dataset.yes ? "Added 20 for tea." : "Nothing was changed."); outFor = b.dataset.yes ? clock : 0; } });
function drawApps(p) {
  if (peek.i >= 0 && Math.abs(scrollY - peek.from) > H * 0.12) peek.i = -1;
  const at = peek.i >= 0 ? "look" : p < 0.36 ? "add" : p < 0.64 ? "read" : "change";
  if (p < 0.6 && card.hidden) answerCard("");
  for (const el of panels) el.classList.toggle("off", el.dataset.at !== at);
  const typed = calm ? ADDRESS : ADDRESS.slice(0, Math.round(ADDRESS.length * clamp((p - 0.02) / 0.18)));
  if ($("address").textContent !== typed) $("address").textContent = typed;
  panels[0].classList.toggle("joined", p > 0.23 || calm);
  if (peek.i >= 0) {
    const [, ask, changes] = APPS[peek.i], words = [peek.i === 5 ? "You could ask for" : "You could ask", ask, changes === undefined ? "Give it an MCP server, and it joins the others." : changes ? "That changes something, so it asks you first." : "That only reads, so it runs at once."];
    words.forEach((w, i) => { if (lookAt[i].textContent !== w) lookAt[i].textContent = w; });
  }
  onApp = peek.i >= 0 ? peek.i : at === "add" ? (p > 0.23 || calm ? 5 : -1) : 0;
}
function moveNames() {
  const here = stage.to.name === "apps" && stage.p > 0.85, box = scene.apps.el.firstElementChild.getBoundingClientRect(), v = stage.seen;
  [...names.children].forEach((b, i) => {
    const o = ORBIT[i], p = here ? stage.project(o.at, v) : null;
    b.style.opacity = here ? 1 : 0; b.style.pointerEvents = here ? "" : "none";
    b.classList.toggle("on", i === onApp);
    if (here) b.style.transform = `translate(${clamp(p.x - b.offsetWidth / 2, 6, W - b.offsetWidth - 6).toFixed(1)}px, ${(p.y - box.top + o.size * v.scale * H * 0.5 * 1.1 + 4).toFixed(1)}px)`;
  });
  wire.style.opacity = here && onApp >= 0 ? 1 : 0;
  if (!here || onApp < 0) return;
  const path = Array.from({ length: 25 }, (_, k) => stage.project(link(onApp, 0.16 + (k / 24) * (0.84 - ORBIT[onApp].size / ORBIT[onApp].r)), v)).map((p) => [p.x, p.y - box.top]);
  wire.firstElementChild.setAttribute("d", "M" + path.map((p) => p.map((n) => n.toFixed(1)).join(" ")).join("L"));
  const u = calm ? 1 : 1 - Math.abs((((clock - outFor) * 0.42) % 1) * 2 - 1), s = u * u * (3 - 2 * u) * 24, k = Math.min(23, Math.floor(s)), dot = wire.lastElementChild;
  dot.setAttribute("cx", mix(path[k][0], path[k + 1][0], s - k)); dot.setAttribute("cy", mix(path[k][1], path[k + 1][1], s - k));
}

/* ---------- settings ---------- */
const WISHES = [
  ["Let Expenses make changes ", ["only when I say yes", "on its own", "never"]],
  ["Remember that ", ["I’m vegetarian", "I count in rupees", "I fly from Delhi"]],
  ["Talk with me in ", ["Hindi", "English", "either one"]],
  ["Take ", ["a moment", "longer", "no time"], " to think"],
  ["Look ", ["dark", "light", "like my computer"]],
];
const wishes = $("wishes");
wishes.innerHTML = WISHES.map(([a, options, b = ""], i) => `<li>${a}<button type="button" data-i="${i}" data-at="0"><span>${options[0]}</span></button>${b}.</li>`).join("");
wishes.addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  const options = WISHES[b.dataset.i][1], span = document.createElement("span");
  b.dataset.at = (+b.dataset.at + 1) % options.length;
  span.textContent = options[b.dataset.at];
  b.replaceChildren(span);
});

/* ---------- the name, at the end ---------- */
function setName() {
  const room = W - 2 * gutter(), g = document.createElement("canvas").getContext("2d"), font = (s) => `600 ${s}px ${LOGO}`;
  g.font = font(100);
  const raw = g.measureText("intelligent u").width / 100, size = Math.min(H * 0.5, room / (raw + 0.2)), w = Math.ceil(size * (raw + 0.4)), h = Math.ceil(size * 1.35), foot = size * 0.95;
  const pic = fromPicture(w, h, (x) => {
    x.font = font(size); x.fillStyle = "#000"; x.fillText("intelligent u", 0, foot);
    const left = size * (raw + 0.045), thick = size * 0.115, tall = size * 0.5;
    x.fillStyle = "rgb(255,0,0)"; x.beginPath(); x.roundRect(left, foot - tall, thick, tall, thick / 2); x.fill();
    x.translate(left + thick / 2, foot - tall - size * 0.17); x.scale(size * 0.0155, size * 0.0155);
    x.fill(new Path2D("M0,-10C1.3,-1.3 1.3,-1.3 10,0C1.3,1.3 1.3,1.3 0,10C-1.3,1.3 -1.3,1.3 -10,0C-1.3,-1.3 -1.3,-1.3 0,-10Z"));
  });
  const calmDown = clamp((size / 215) ** 1.3 * 1.15, 0.2, 1), pale = [hex("#fff8ea"), hex("#ffcf9f"), hex("#ff9a5e")], hot = hex("#fff6e6");
  stage.add("name", { ...inPlace(stage, pic, { x: (W - size * (raw + 0.2)) / 2, y: H * 0.4 - h / 2 }, 1, (p, rand) => ({ color: p.r > 100 ? hot : ramp(pale, p.y / h), light: (p.r > 100 ? 1 : 0.75 + rand() * 0.25) * calmDown, size: mix(0.7, 1.05, calmDown) })), view: (t, c) => ({ mode: 0, y: c.end }) });
}

/* ---------- every frame ---------- */
let last = 0, eased = 0, dayNow = null, covered = false, clock = 0, introDone = false;
function wantAt(y) {
  const { trust, voice, apps, end } = scene;
  if (y < H * 0.42) return hero.want;
  if (y > trust.top - H * 0.7 && y < trust.top + trust.height - H * 0.8) return "peaks";
  if (y > voice.top - H * 0.35 && y < voice.top + voice.height - H * 0.75) return "voice";
  if (y > apps.top - H * 0.6 && y < apps.top + apps.height - H * 0.8) return "apps";
  return y > end.top - H * 0.45 ? "name" : "dust";
}
function frame(ms) {
  const dt = Math.min(1, (ms - last) / 1000), y = scrollY;
  last = ms; clock += dt;
  eased = calm ? y : eased + (y - eased) * (1 - Math.exp(-dt * 9));
  if (Math.abs(eased - y) < 0.2) eased = y;
  pointer.x += (pointer.tx - pointer.x) * Math.min(1, dt * 3); pointer.y += (pointer.ty - pointer.y) * Math.min(1, dt * 3);
  if (!held) { spot.yaw *= Math.exp(-dt * 0.5); spot.push *= Math.exp(-dt * 0.7); }

  const seen = (s) => y + H > s.top - 80 && y < s.top + s.height + 80;
  if (seen(scene.dawn)) drawDawn(progress(scene.dawn, eased));
  if (seen(scene.change)) drawChange(progress(scene.change, eased));
  if (seen(scene.kinds)) kinds.draw(clock);
  if (seen(scene.trust)) drawTrust(clamp((eased - scene.trust.top + H) / H));
  if (seen(scene.voice)) drawVoice(progress(scene.voice, eased));
  if (seen(scene.apps)) drawApps(progress(scene.apps, eased));
  for (const [k, to] of [["you", level.toYou], ["it", level.toIt]]) {
    const beat = calm ? to * 0.6 : to * (0.62 + 0.38 * Math.sin(clock * 9.1) * Math.sin(clock * 5.3 + 1) + 0.16 * Math.sin(clock * 17));
    level[k] += (beat - level[k]) * Math.min(1, dt * (to ? 9 : 13));
  }

  const look = skyAt(eased), day = look.night < 0.5;
  if (day !== dayNow) { dayNow = day; document.documentElement.classList.toggle("day", day); }
  const over = y > scene.kinds.top - 40 && y < scene.trust.top || y > scene.mine.top && y < scene.end.top;
  if (over !== covered) { covered = over; document.documentElement.classList.toggle("covered", over); }
  if (stage) {
    const want = wantAt(y);
    if (introDone && want !== (stage.next?.name ?? stage.to.name)) stage.go(want, calm ? 0.001 : want === "dust" ? 1.5 : inHero() ? 2.1 : 1.2);
    if (introDone && inHero() && !hero.busy) {
      hero.wait -= dt;
      if (hero.auto && hero.wait <= 0) { hero.at = (hero.at + 1) % ORDER.length; ask(KNOWS[ORDER[hero.at]].ask, ORDER[hero.at]); }
    }
    const pinned = (s) => { const out = s.top + s.height - H; return y < s.top ? ((y - s.top) / H) * 2 : y > out ? ((y - out) / H) * 2 : 0; };
    const turned = spot.yaw;
    spot.yaw += pointer.x * 0.16 * moves; spot.rx = spot.push - pointer.y * 0.1 * moves;
    stage.draw(dt, look, {
      pointer: [pointer.x, pointer.y], scroll: eased / H, y, you: level.you, it: level.it,
      title: calm ? 1 : introDone ? clamp(1.15 - (y / H) * 1.5) : showTitle, trust: pinned(scene.trust), apps: pinned(scene.apps), end: ((y - (scene.end.top + scene.end.height - H)) / H) * 2,
    });
    range.classList.toggle("formed", stage.to.name === "peaks");
    if (seen(scene.apps)) moveNames();
    if (tagged.length && inHero()) moveTags();
    spot.yaw = turned;
  }
  requestAnimationFrame(frame);
}

async function intro() {
  if (!calm && inHero()) {
    stage.go("title", 1.9);
    await settled("title");
    const from = performance.now();
    await new Promise((done) => { const up = (now) => { showTitle = clamp((now - from) / 900); if (showTitle < 1) requestAnimationFrame(up); else done(); }; requestAnimationFrame(up); });
  }
  introDone = true;
  if (inHero()) ask(KNOWS.saturn.ask, "saturn");
}
function arrange() {
  measure();
  if (stage) { stage.resize(); setTitle(); setRange(); setName(); }
  chart.layout(); kinds.layout(); toldFor = -1;
  measure();
  drawDawn(progress(scene.dawn, scrollY)); drawChange(progress(scene.change, scrollY)); drawVoice(progress(scene.voice, scrollY)); drawApps(progress(scene.apps, scrollY));
}
async function start() {
  await Promise.all([...[400, 460, 500].map((w) => document.fonts.load(`${w} 40px "Mona Sans"`, "Get")), document.fonts.load('600 40px "Anek Devanagari"', "ui दिखाओ")]);
  const isLand = await landAt();
  kinds = makeKinds($("rows"), isLand);
  try { stage = new Stage($("stage")); document.documentElement.classList.add("gl"); }
  catch (error) { console.error(error); document.documentElement.classList.add("still"); }
  if (stage) {
    const made = { saturn, globe: () => globe(isLand), dna, caffeine, ripple, music };
    stage.add("voice", { ...voice(), view: () => ({ mode: 5, scale: wide ? 1.0 : 0.8, y: wide ? 0.04 : 0.16, gain: 0.85 }) });
    stage.add("apps", { ...apps(), view: (t, c) => ({ mode: 1, scale: wide ? Math.min(0.56, aspect * 0.33) : Math.min(0.35, aspect * 0.5), front: 9, gain: 0.95, x: wide ? aspect * 0.36 : 0, y: (W > 1100 ? 0.04 : 0.11) + c.apps, yaw: Math.sin(t * 0.2) * 0.16 * moves + spot.yaw * 0.5, rx: 0.72 + spot.rx * 0.6, beat: 0.3, rest: 0.6 }) });
    for (const k of ORDER) { stage.add(k, { ...made[k](), view: KNOWS[k].view }); await new Promise((r) => setTimeout(r)); }
    stage.onlevel = setTitle;
    $("stage").addEventListener("webglcontextlost", () => location.reload());
  }
  arrange();
  eased = scrollY;
  let wait, was = [innerWidth, innerHeight];
  addEventListener("resize", () => {
    clearTimeout(wait);
    wait = setTimeout(() => {
      const bar = innerWidth === was[0] && was[0] < 700 && Math.abs(innerHeight - was[1]) < 120;   // a phone's address bar
      if (!bar) { was = [innerWidth, innerHeight]; arrange(); }
    }, 160);
  });
  requestAnimationFrame((ms) => { last = ms; frame(ms); });
  if (stage) intro();
}
start();
}
