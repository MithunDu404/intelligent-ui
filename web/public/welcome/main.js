// The conductor: a question brings a new sky, each scene asks the dust for a shape, and a full stop turns into the next scene. Words are real text, above all of it.
"use strict";
{
const $ = (id) => document.getElementById(id);
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
const mix = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const tint = (h) => hex(h).map((v) => v / 255);
const FACE = '"Bricolage Grotesque", "Anek Devanagari", "Segoe UI", sans-serif', LOGO = '"Anek Devanagari", sans-serif';

/* ---------- the skies: horizon, low, high, top, then the planet and the dust. By day or by night, nothing else ---------- */
const { paper, night, sun, sea, glow } = INK;
const sky = (day, horizon, low, high, top, ground) => ({ day, words: day ? night : paper, stops: [horizon, low, high, top].flatMap(tint), ground: tint(ground), dust: tint(day ? sun : glow) });
const DAY = sky(true, glow, "#ffd9ac", "#ffeed4", "#fff6e6", sun), DARK = sky(false, "#17817d", "#0c4a4e", night, "#052228", sun);
const SKIES = { saturn: DAY, globe: DARK, caffeine: DAY, dna: DARK, music: DAY, ripple: DARK, apps: sky(false, sea, "#0b4c50", night, "#052228", night), end: sky(true, glow, "#ffd3a0", "#ffeacb", "#fff3df", night) };
// sun: across, up, size, how much of it shows. look: height of the planet's edge, streaks, unused, planet.
const LIGHT = { solid: 1, dustA: 0.5, sunC: tint(sun) };
const GROUND = { sun: [0, 0, 0.2, 0], look: [-0.6, 0.8, 0, 1] }, OPEN = { sun: [0, -1.5, 0.3, 0], look: [-2, 0.7, 0, 0] }, LAST = { sun: [0, -0.5, 0.42, 1], look: [-0.5, 0.8, 0, 1] };
const lit = { from: "saturn", to: "saturn", far: 0 };
function flood(kind) {
  const to = kind ?? "saturn";
  if (to === lit.to) return;
  lit.from = lit.to; lit.to = to; lit.far = calm ? 9 : 0.001;
}
const late = (y) => y > scene.show.top + scene.show.height * 0.7, dusk = (y) => smooth(scene.end.top - H * 1.12, scene.end.top + scene.end.height - H * 1.15, y);
const springs = () => [wide ? aspect * 0.2 : 0, room.y];   // where a new sky comes from: behind the shape
function skyAt(y) {
  if (!late(y)) {
    const a = SKIES[lit.from], b = SKIES[lit.to], t = clamp(lit.far / 2);
    const planet = dotAt.inSky ? [((dotAt.x / W) * 2 - 1) * aspect, 1 - (dotAt.y / H) * 2, (dotAt.r / H) * 2, 1] : GROUND.sun;
    return { ...LIGHT, ...GROUND, sun: planet, ...a, dustC: a.dust.map((v, i) => mix(v, b.dust[i], t)), grain: 3.1, next: b, flood: [...springs(), lit.from === lit.to ? 0 : lit.far] };
  }
  const t = dusk(y), both = (k) => OPEN[k].map((v, i) => mix(v, LAST[k][i], t));
  return { ...LIGHT, ...SKIES.apps, dustC: SKIES[t > 0.5 ? "end" : "apps"].dust, grain: 2.6, sun: both("sun"), look: both("look"), next: SKIES.end, flood: [0, -1, t * (aspect + 2.8)] };
}

/* ---------- the page ---------- */
const title = $("title");
const scene = Object.fromEntries(["top", "show", "apps", "end"].map((id) => [id, { el: $(id) }]));
let W, H, aspect, wide, stage, wall, demos;
const room = { y: 0.2, h: 0.46 };   // between the top and the headline: the middle and half the height, for the shapes
const progress = (s, y) => clamp((y - s.top) / Math.max(1, s.height - H));
const gutter = () => parseFloat(getComputedStyle(scene.top.el).paddingLeft);
const inHero = () => wasAt < H * 0.42;   // not scrollY: asking for it in the middle of a frame lays the page out again
function measure() {
  W = document.documentElement.clientWidth; H = innerHeight; aspect = W / H; wide = W > 900;
  for (const s of Object.values(scene)) { const r = s.el.getBoundingClientRect(); s.top = r.top + scrollY; s.height = r.height; }
  const high = wide ? 70 : 178, low = title.getBoundingClientRect().top + scrollY + stop.size * 0.1;
  room.y = 1 - (high + low) / H; room.h = Math.max(0.2, (low - high) / H);
  // the planet's edge stays above the words that stand on it
  const { end } = scene, drop = (aspect * 0.86) ** 2 / (16 + aspect * 18);   // the edge falls away towards the sides
  const above = (el, from) => 1 - ((el.getBoundingClientRect().top + scrollY - from - 14) / H) * 2 + drop;
  GROUND.look[0] = above(document.querySelector(".foot"), 0); LAST.look[0] = Math.max(-0.5, above(document.querySelector(".last"), end.top + end.height - H));
  LAST.sun[1] = LAST.look[0] + 0.16; LAST.sun[2] = wide ? 0.46 : 0.36;
}

/* ---------- what the dust knows ---------- */
const spot = { yaw: 0, rx: 0, push: 0 }, moves = calm ? 0 : 1;
const lifted = (c) => (c.y / H) * 2;
const ring2 = (a, r) => [Math.cos(a) * r, 0, Math.sin(a) * r];
const atom = (i) => ATOMS[i].slice(1).map((v) => v * MOL);
const KNOWS = {
  saturn: {
    ask: "How wide are Saturn’s rings?", chip: "Saturn’s rings", words: /saturn|ring|planet|space/i, said: "273,000 km across. 10\u00a0metres\u00a0thick.",
    view: (t, c) => ({ mode: 2, scale: Math.min(room.h * 0.98, aspect * (wide ? 0.262 : 0.42)), gain: 1, x: wide ? aspect * 0.25 : 0, y: room.y + lifted(c), rx: 0.36 + spot.rx * 0.5, rz: -0.34 + spot.yaw * 0.25 }),
    labels: [[ring2(-0.16, 1.985), "Cassini Division", ""]], fixed: true,
  },
  globe: {
    ask: "Flights from Delhi", chip: "Flights", words: /delhi|flight|fly|globe|world|earth|map|country/i, said: "Sydney is the long one.",
    view: (t, c) => ({ mode: 3, scale: Math.min(room.h * 0.93, aspect * 0.8), x: wide ? aspect * 0.24 : 0, y: room.y + lifted(c), yaw: -1.5 + Math.sin(t * 0.16) * 0.22 * moves + spot.yaw, rx: 0.28 + spot.rx, beat: 0.34, rest: 0.95 }),
    labels: Object.entries(PLACES).map(([n, at]) => [onEarth(...at, 1.02), n, ""]),
  },
  dna: {
    ask: "Show me the double helix", chip: "DNA", words: /dna|helix|gene|cell|biolog/i, said: "Two strands, wound together.",
    view: (t, c) => ({ mode: 1, scale: room.h * (wide ? 1.04 : 0.62), gain: 1.15, x: wide ? aspect * 0.42 : 0, y: room.y + lifted(c), yaw: t * 0.35 * moves + spot.yaw * 2, rx: 0.1 + spot.rx, rz: wide ? -1.42 : -1.2, beat: 0.12, rest: 0.95 }),
    labels: [],
  },
  caffeine: {
    ask: "What does caffeine look like?", chip: "Caffeine", words: /caffeine|coffee|tea|molecule|chem|atom/i, said: "Two rings, four nitrogens.",
    view: (t, c) => ({ mode: 1, scale: Math.min(room.h * 0.86, aspect * 0.74), gain: 1, x: wide ? aspect * 0.24 : 0, y: room.y + lifted(c), yaw: Math.sin(t * 0.4) * 0.65 * moves + spot.yaw, rx: 0.12 + spot.rx, rz: 0.1 }),
    labels: [[atom(0), "Oxygen", ""], [atom(5), "Nitrogen", ""]],
  },
  ripple: {
    ask: "Plot sin(r) / r", chip: "sin(r) / r", words: /sin|cos|plot|graph|math|formula|wave|surface/i, said: "One peak, then ripples.",
    view: (t, c) => ({ mode: 1, scale: Math.min(room.h * 1.02, aspect * 0.62), gain: 1.2, x: wide ? aspect * 0.28 : 0, y: room.y + room.h * 0.04 + lifted(c), yaw: 0.5 + t * 0.12 * moves + spot.yaw, rx: 0.52 + spot.rx }),
    labels: [[[0, 0.68, 0], "1 at the centre", ""]],
  },
  music: {
    ask: "Twinkle, twinkle as sheet music", chip: "Sheet music", words: /twinkle|music|song|note|tune|sing|piano/i, said: "Up a fifth, then one more.",
    view: (t, c) => ({ mode: 1, scale: Math.min(room.h * 1.5, aspect * (wide ? 0.37 : 0.62)), gain: 1, x: wide ? aspect * 0.36 : 0, y: room.y + lifted(c), yaw: Math.sin(t * 0.3) * 0.16 * moves + spot.yaw * 0.5, rx: spot.rx * 0.6, rz: 0.02, beat: 0.22, rest: 0.9 }),
    labels: TUNE.map(([, , word], k) => { const [x, y] = onStaff(noteAt(k)[0], 490); return [[x, y, staffBend(x)], word, "bare"]; }),
  },
};
// The ball is left out: there the full stop is the planet.
const seedView = () => ({ mode: 2, scale: (dotAt.r / H) * 2, x: ((dotAt.x / W) * 2 - 1) * aspect, y: 1 - (dotAt.y / H) * 2, rx: 0.36, rz: -0.34, rest: 0 });
const ORDER = ["saturn", "globe", "caffeine", "dna", "music", "ripple"];   // day and night in turn

/* ---------- shapes, made by a worker one after the other ---------- */
const maker = new Worker("maker.js"), line = [];
let making = null, broken = null;
function next() { making = line.shift() ?? null; if (making) maker.postMessage(making.job, making.job.picture ? [making.job.picture] : []); }
maker.onmessage = ({ data }) => { const { done, fail } = making; next(); if (data.error) fail(new Error(data.error)); else done(data); };
maker.onerror = (e) => { broken = new Error(e.message || "maker.js could not be loaded"); for (const it of [making, ...line]) it?.fail(broken); line.length = 0; making = null; };
async function shape(job, view, labels, soon) {
  if (broken) throw broken;
  const made = await new Promise((done, fail) => { const it = { job: { count: stage.most, ...job }, done, fail }; if (soon) line.unshift(it); else line.push(it); if (!making) next(); });
  stage.add(job.name, { ...made, view, labels });
  if (job.name === "saturn") stage.add("seed", { ...made, view: seedView });
}
async function picture(name, w, h, paint, view, job, soon) {
  const c = Object.assign(document.createElement("canvas"), { width: Math.round(w), height: Math.round(h) });
  paint(c.getContext("2d", { willReadFrequently: true }));
  await shape({ name, picture: await createImageBitmap(c), page: { W, H, aspect }, ...job }, view, [], soon);
}

/* ---------- the headline: real letters that fill the width, rise one by one, hop when a new sky passes and lean to the pointer ---------- */
const TIGHT = -0.04, WORDS = title.textContent;
const set = (g, weight, size, tight = TIGHT, face = FACE) => { g.font = `${weight} ${size}px ${face}`; g.letterSpacing = `${size * tight}px`; };
const stop = { x: 0, y: 0, r: 8, size: 100, hop: -9, drop: -9 };   // the full stop, where it rests on the page
let letters = [], rows = 0, titled = false;
function fitTitle() {
  const lines = W > 640 ? [WORDS] : ["Get the", "picture."];
  if (rows !== lines.length) {
    rows = lines.length; let n = 0;
    title.setAttribute("aria-label", WORDS);
    title.innerHTML = lines.map((l) => `<span class="line" aria-hidden="true">${[...l].map((c) => (c === " " ? " " : `<span${c === "." ? ' class="stop"' : ""}><b style="--n:${WORDS.length - n++}">${c}</b></span>`)).join("")}</span>`).join("");
    letters = [...title.querySelectorAll(".line > span")].map((el, i) => ({ el, own: (i * 0.618) % 1, at: -9, passed: false, was: "", words: "" }));
  }
  for (const { el } of letters) el.style.transform = "";
  title.style.fontSize = "100px";
  const widest = Math.max(...[...title.children].map((l) => l.getBoundingClientRect().width)) / 100, size = Math.min(H * (W > 640 ? 0.3 : 0.19), (W - 2 * gutter()) / widest);
  title.style.fontSize = `${size}px`;
  const g = document.createElement("canvas").getContext("2d");
  set(g, 800, size);
  for (const l of letters) { const r = l.el.getBoundingClientRect(); l.x = r.left + r.width / 2; l.y = r.top + scrollY + r.height / 2; l.was = ""; }
  const last = letters.at(-1).el.getBoundingClientRect(), { fontBoundingBoxAscent: up, fontBoundingBoxDescent: down } = g.measureText(".");
  Object.assign(stop, { size, r: size * 0.088 });
  stop.x = last.left + size * 0.02 + stop.r; stop.y = last.top + scrollY + (last.height + up - down) / 2 - stop.r;
}
function moveTitle(y) {
  if (y > H) return;
  title.style.opacity = clamp(2.3 - (y / H) * 3.2);
  const far = lit.from === lit.to ? 0 : lit.far, [sx, sy] = springs(), u = clamp(y / H), px = ((pointer.x + 1) / 2) * W, py = ((1 - pointer.y) / 2) * H + y, reach = stop.size * 0.62;
  for (const l of letters) {
    const passed = far > Math.hypot((l.x / W * 2 - 1) * aspect - sx, 1 - (l.y / H) * 2 - sy) + 0.06;
    if (passed !== l.passed) { l.passed = passed; if (passed) l.at = clock; }
    const words = SKIES[passed || !far ? lit.to : lit.from].words;
    if (words !== l.words) l.el.style.color = l.words = words;
    const t = clamp((clock - l.at) / 0.75), near = Math.exp(-(((l.x - px) / reach) ** 2) - ((l.y - py) / (reach * 1.3)) ** 2);
    const up = calm ? 0 : Math.sin(Math.PI * t) * (1 - t) * 0.34 + near * 0.085 + u * u * (0.5 + l.own * 2.2), lean = calm ? 0 : (near * (l.x - px)) / reach * 9 + (l.own - 0.5) * u * u * 70;
    const now = `translateY(${(-up * stop.size).toFixed(1)}px) rotate(${lean.toFixed(2)}deg)`;
    if (now !== l.was) l.el.style.transform = l.was = now;
  }
}

/* ---------- words that rise into place one after the other ---------- */
const split = (text) => text.split(" ").map((w, i) => `<span class="w"><b style="--n:${i}">${w}</b></span>`).join(" ");
/** As far as the page is scrolled: `come` 0 to 1 brings them up from below, `leave` takes them on upwards. */
function scrub(el, come, leave) {
  const words = (el.rising ??= [...el.querySelectorAll("b")]), each = (t, k) => 1 - (1 - clamp(t * (1 + (words.length - 1) * 0.22) - k * 0.22)) ** 3;
  words.forEach((b, k) => { const y = `translateY(${((1 - each(come, k) - each(leave, k)) * 160).toFixed(1)}%)`; if (b.was !== y) b.style.transform = b.was = y; });
}
const heads = [document.querySelector(".last h2")];
for (const el of heads) { el.innerHTML = split(el.textContent); el.classList.add("words"); }
const seeing = new IntersectionObserver((all) => all.forEach((e) => e.target.classList.toggle("up", e.isIntersecting)), { rootMargin: "0px 0px -12% 0px" });
heads.forEach((el) => seeing.observe(el));

/* ---------- asking ---------- */
const form = $("form"), box = $("ask"), answer = $("answer"), chips = $("chips"), tags = $("tags");
const hero = { want: "dust", shown: null, at: 0, wait: 0, auto: !calm, busy: false };
chips.innerHTML = ORDER.map((k) => `<button type="button" data-k="${k}" aria-pressed="false">${KNOWS[k].chip}</button>`).join("");
const pause = (ms) => new Promise((r) => setTimeout(r, calm ? 0 : ms));
const settled = async (name, turn = turnNo) => { while (!(stage.settled && stage.to.name === name) && inHero() && turn === turnNo) await new Promise(requestAnimationFrame); };
const busy = (on) => { hero.busy = on; form.classList.toggle("busy", on); };

function say(asked, said) {
  const words = (s, from) => s.split(" ").flatMap((w, i) => { const e = document.createElement("i"); e.textContent = w; e.style.setProperty("--n", from + i); return i ? [" ", e] : [e]; });
  answer.querySelector(".asked").replaceChildren(...words(asked, 0));
  answer.querySelector(".said").replaceChildren(...words(said, 4));
  answer.getBoundingClientRect();
  answer.classList.remove("off");
}
function wordsAsDust(text) {
  const r = box.getBoundingClientRect(), st = getComputedStyle(box), k = 2;
  return picture("words", r.width * k, r.height * k, (g) => {
    set(g, st.fontWeight, parseFloat(st.fontSize) * k, -0.012); g.fillStyle = "#fff"; g.textBaseline = "middle";
    g.fillText(text, 0, (r.height / 2 + 1) * k);
  }, (t, c) => ({ mode: 0, y: lifted(c) }), { at: { x: r.left, y: r.top + scrollY }, scale: k, every: 5 }, true);
}
function spelled(text) {
  const g = document.createElement("canvas").getContext("2d");
  set(g, 800, 100, -0.04);
  const space = W * (wide ? 0.56 : 0.86), across = g.measureText(text).width / 100, size = Math.min(H * room.h * 0.4, space / across), w = Math.ceil(across * size) + 10, h = Math.ceil(size * 1.6);
  const left = wide ? W - gutter() - w : (W - w) / 2;
  return picture("spelled", w, h, (x) => { set(x, 800, size, -0.04); x.fillStyle = "#fff"; x.fillText(text, 4, size * 1.05); }, (t, c) => ({ mode: 0, y: lifted(c) }), { at: { x: left, y: ((1 - room.y) / 2) * H - h / 2 } }, true);
}

const asked = {}, known = (k, soon = true) => (asked[k] ??= shape({ name: k }, KNOWS[k].view, KNOWS[k].labels, soon));
let turnNo = 0;
async function ask(text, kind, typed) {
  const me = ++turnNo, stale = () => me !== turnNo, to = kind ?? "spelled";
  busy(true);
  answer.classList.add("off"); clearTags();
  for (const b of chips.children) b.setAttribute("aria-pressed", b.dataset.k === kind);
  hero.want = "dust"; stage.go("dust", 1.3);
  form.classList.remove("gone");
  const ready = Promise.all([wordsAsDust(text), kind ? known(kind) : spelled(text)]);
  if (!typed) {
    box.value = "";
    for (let i = 1; i <= text.length; i++) { box.value = text.slice(0, i); await pause(26 + Math.random() * 34); if (stale()) return; }
  }
  await settled("dust"); if (stale()) return;
  await Promise.all([ready, pause(220)]); if (stale()) return;
  if (!inHero()) { busy(false); hero.wait = 0; return; }
  form.classList.add("gone");
  hero.want = to; hero.shown = kind;
  stage.burst("words", to, calm ? 0.001 : 2.5);
  flood(kind); stop.hop = clock;
  await pause(1500); if (stale()) return;
  say(text, kind ? KNOWS[kind].said : "The app would draw this one.");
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

/* ---------- the full stop: it falls out of the headline and fills the next scene ---------- */
const dotEl = $("dot"), dotAt = { x: 0, y: 0, r: 8 }, LANDS = 0.47, DOT = 0.13;   // how big it is when it has fallen, of the shorter side
let dotWas = "";
const bounce = (t) => (t < 0.45 ? (t / 0.45) ** 2 : t < 0.78 ? 1 - 0.2 * (1 - ((t - 0.615) / 0.165) ** 2) : t < 1 ? 1 - 0.05 * (1 - ((t - 0.89) / 0.11) ** 2) : 1);
function moveDot(y, p) {
  const u = clamp(y / scene.show.top), out = !titled || p > 0 || !stage;
  dotAt.inSky = !out && u > 0.62;   // from here on the ring passes in front of it, so the sky draws it, under the dust
  const go = smooth(0.06, 0.8, u), swell = smooth(0.45, 1, u);
  const hop = clamp((clock - stop.hop) / 0.62), drop = calm ? 1 : bounce(clamp((clock - stop.drop) / 1.05)), up = Math.sin(hop * Math.PI) * stop.r * 5 * (1 - go);
  const x = mix(stop.x, W / 2, go), at = mix(mix(-60, stop.y, drop) - up - y, H * 0.5, smooth(0.1, 0.9, u)), r = mix(stop.r, Math.min(W, H) * DOT, swell);
  Object.assign(dotAt, { x, y: at, r });
  const squash = calm ? 0 : hop > 0.86 && hop < 1 ? 0.28 * Math.sin(((hop - 0.86) / 0.14) * Math.PI) : -0.16 * Math.sin(Math.PI * clamp((u - 0.1) / 0.7));
  const now = out || dotAt.inSky ? "" : `translate(${x.toFixed(1)}px, ${(at + r * squash).toFixed(1)}px) scale(${(r * (1 + squash) / 100).toFixed(4)}, ${(r * (1 - squash) / 100).toFixed(4)})`;
  if (now === dotWas) return;
  dotWas = now; dotEl.style.opacity = now ? 1 : 0; dotEl.style.transform = now;
}

/* ---------- one chart, then all the others ---------- */
$("asks").innerHTML = ASKS.map((a) => `<li><span class="sr">${a.say}: </span>${a.answer}</li>`).join("");
const chartEl = $("chart"), chart = makeChart(chartEl), shout = $("shout"), typedEl = $("typed"), showEl = scene.show.el, press = $("press"), ink = press.getContext("2d"), over = $("play"), inkOver = over.getContext("2d"), told = [...$("asks").children];
shout.innerHTML = `<span>${split(shout.textContent)}</span>`;
typedEl.innerHTML = [...ASKS.map((a) => a.say), "Not just charts."].map((t, i) => `<p>${split(i === 2 ? `${t}.` : t)}${i < 2 ? `<i${t.endsWith("?") ? ' class="under"' : ""}></i>` : ""}</p>`).join("");
const LINES = [...typedEl.children], ENDS = LINES.slice(0, 2).map((l) => l.lastElementChild);
const verbs = Object.fromEntries([...document.querySelectorAll(".demo")].map((el) => { const h = el.querySelector("h2"); h.innerHTML = split(h.textContent).replace(/\.<\/b>/, '<i class="stop">.</i></b>'); return [el.dataset.k, h]; }));
{ const q = document.querySelector(".spoken"), bars = (n) => Array.from({ length: n }, (_, k) => `<u style="--k:${k};--tall:${(0.3 + 0.7 * Math.abs(Math.sin(k * 1.7 + n))).toFixed(2)}"></u>`).join("");
  q.innerHTML = q.textContent.split(" ").map((w, i) => `<span style="--n:${i}"><i aria-hidden="true">${bars(Math.min(9, 2 + w.length))}</i><b>${w}</b></span>`).join(" "); }
// The chart stands on the sun, then the night, then paper. Each colour grows out of the full stop before it.
const COATS = [sun, night, paper];
// When each thing happens, in screens scrolled since the scene took hold. LONG and the height of .show go together.
const LONG = 9.6, AT = {
  coat: [[0, 0.27], [1.68, 1.96], [2.56, 2.84]], turn: [0.5, 0.58],
  ask: [[[0.88, 1.06], [1.68, 1.8]], [[1.92, 2.08], [2.56, 2.68]], [[2.8, 2.96], [3.2, 3.3]], [[3.28, 3.42], [3.54, 3.64]]],
  rain: [0.55, 1.34], fold: [[1.96, 2.32], [2.84, 3.16]], pull: [3.58, 4.08],
  fly: [[4.3, 4.78], [5.4, 5.92], [6.57, 7.1], [7.75, 8.22], [8.87, 9.58]],
};
const through = ([a, b], at) => (calm ? +(at >= (a + b) / 2) : clamp((at - a) / (b - a)));
let drawnAt = -1, part = "", covered = false, at = { x: 0, y: 0, stops: [] }, hub = [0, 0], circles = [], barDay = true;
/** Which colour is behind a place in the scene. */
const tone = (x, y) => Math.max(0, circles.findLastIndex((c) => Math.hypot(x - c.x, y - c.y) < c.r));
// A faint tooth on the flat colours. It is painted here, under the words.
const GRAIN = (() => {
  const c = Object.assign(document.createElement("canvas"), { width: 256, height: 256 }), x = c.getContext("2d"), px = x.createImageData(256, 256), rand = rng(5), [dark, light] = inks("night", "paper");
  for (let i = 0; i < 256 * 256; i++) px.data.set([...(rand() < 0.5 ? dark : light), rand() ** 2 * 34], i * 4);
  x.putImageData(px, 0, 0);
  return ink.createPattern(c, "repeat");
})();
function drawPress(coats, born, q, gone) {
  const from = [{ x: W / 2, y: H / 2, r: Math.min(W, H) * DOT }, ...at.stops];
  circles = coats.map((t, i) => { const { x, y, r } = from[i], far = Math.hypot(Math.max(x, W - x), Math.max(y, H - y)); return { x, y, r: t <= 0 ? 0 : t >= 1 ? Infinity : r + (far - r) * t ** 1.7 }; });
  ink.clearRect(0, 0, W, H);
  if (gone) return;
  const base = circles.findLastIndex((c) => c.r === Infinity);
  circles.forEach(({ x, y, r }, i) => {
    if (i < base || !r) return;
    ink.fillStyle = COATS[i];
    if (r === Infinity) { ink.fillRect(0, 0, W, H); return; }
    ink.beginPath(); ink.arc(x, y, r, 0, 7);
    // rings of dots run ahead of the edge
    for (let k = 1; k < 5; k++) {
      const far = r * (1 + k * 0.05) + k * 5, size = Math.min(13, r * 0.035) * (1 - k * 0.19), n = Math.floor((far * 6.283) / (Math.min(13, r * 0.035) * 2.5 + 1));
      for (let j = 0; j < n; j++) { const a = ((j + (k % 2) / 2) / n) * 6.283, px = x + Math.cos(a) * far, py = y + Math.sin(a) * far; if (px > -14 && px < W + 14 && py > -14 && py < H + 14) { ink.moveTo(px + size, py); ink.arc(px, py, size, 0, 7); } }
    }
    ink.fill();
  });
  if (base >= 0) { ink.fillStyle = GRAIN; ink.fillRect(0, 0, W, H); }
  if (born > 0 && q < 1) { ink.save(); ink.translate(at.x, at.y); chart.rain(ink, born, q); ink.restore(); }
}
const NIGHTS = ["loan", "molecule", "orbit"];
let flying = false;
function drawFlight(s, dt) {
  const leg = AT.fly.findLastIndex(([a]) => s > a), u = leg < 0 ? 0 : through(AT.fly[leg], s), open = leg < 4 && u > 0.9 ? STOPS[leg] : leg > 0 && u < 0.06 ? STOPS[leg - 1] : null;
  demos.tick(dt, clock, open);
  if (s > AT.pull[0] - 0.1 && (leg === 4 || u < 1)) wall.draw(clock, leg);
  AT.fly.slice(0, 4).forEach((f, i) => scrub(verbs[STOPS[i]], clamp((through(f, s) - 0.76) / 0.24), clamp(through(AT.fly[i + 1], s) / 0.24)));
  if (leg >= 0) { wall.fly(leg, u, [1 - smooth(0, 0.5, u), leg === 4 ? 0 : smooth(0.42, 1, u)], inkOver, clock); flying = true; }
  else if (flying) { flying = false; drawnAt = -1; inkOver.clearRect(0, 0, W, H); }
  const e = leg === 4 ? u : 0;
  frameEl.style.opacity = over.style.opacity = calm ? +(e < 0.5) : 1 - smooth(0.74, 1, e);
  bar.classList.toggle("dived", leg >= 0 && u > 0.06 && u < (leg === 4 ? 0.8 : 0.9));
  return { leg, u, e, under: leg < 0 ? null : STOPS[u > 0.5 ? leg : Math.max(0, leg - 1)] };
}
function drawShow(p, dt = 0) {
  const s = p * LONG, { leg, e, under } = drawFlight(s, dt);
  barDay = under ? !NIGHTS.includes(under) : tone(W * 0.8, 40) !== 1;
  if (p === drawnAt) return;
  drawnAt = p;
  const coats = AT.coat.map((c) => through(c, s)), rain = through(AT.rain, s), q = smooth(...AT.pull, s), born = calm ? rain : through(AT.turn, s);
  covered = coats[0] >= 1 && e <= 0.74;
  drawPress(coats, born, rain, e > 0.74);
  shout.style.clipPath = coats[0] < 1 ? `circle(${circles[0].r.toFixed(1)}px)` : "none";
  shout.style.opacity = 1 - born; shout.style.visibility = born < 1 && coats[0] > 0 ? "" : "hidden";
  LINES.forEach((l, i) => scrub(l, ...AT.ask[i].map((a) => through(a, s))));
  told.forEach((l, i) => l.classList.toggle("on", s > AT.ask[i][0][1] + (i ? 0.2 : 0.5) && s < AT.ask[i][1][0]));
  ENDS.forEach((el, i) => { const come = through([AT.ask[i][0][1] - 0.05, AT.ask[i][0][1] + 0.06], s), seen = coats[i + 1] > 0 || el.className ? 0 : come; el.style.transform = `scale(${(seen * (1 + Math.sin(come * Math.PI) * 0.6)).toFixed(3)})`; });
  chart.draw(through(AT.fold[0], s) + through(AT.fold[1], s), rain, (x, y) => tone(x + at.x, y + at.y), coats.join());
  const now = [!through(AT.ask[0][0], s) && "early", s > AT.pull[0] - 0.1 && "leaving", q > 0 && "pulling", s > AT.fly[0][0] - 0.07 && "diving", e >= 1 && "gone"].filter(Boolean).join(" ");
  if (now !== part) { part = now; showEl.className = `show ${now}`; }
  if (leg < 0) wall.pull(calm ? +(q > 0.5) : q);
}
function sowShout(pin) {
  const c = Object.assign(document.createElement("canvas"), { width: Math.ceil(W / 2), height: Math.ceil(H / 2) }), g = c.getContext("2d", { willReadFrequently: true }), size = parseFloat(getComputedStyle(shout).fontSize);
  g.scale(0.5, 0.5); set(g, 800, size, -0.05);
  const { fontBoundingBoxAscent: up, fontBoundingBoxDescent: down } = g.measureText("A");
  for (const b of shout.querySelectorAll("b")) { const r = b.getBoundingClientRect(); g.fillText(b.textContent, r.left - pin.left, r.top - pin.top + (r.height + up - down) / 2); }
  const { data, width, height } = g.getImageData(0, 0, c.width, c.height), filled = (x, y) => data[((y >> 1) * width + (x >> 1)) * 4 + 3] > 120;
  let area = 0;
  for (let i = 3; i < data.length; i += 4) if (data[i] > 120) area += 4;
  const step = Math.sqrt(area / chart.total()) * 0.98, spots = [];
  for (let y = step / 2, row = 0; y < height * 2; y += step, row++) for (let x = (row % 2) * step * 0.5; x < width * 2; x += step) if (filled(x, y)) spots.push([x - at.x, y - at.y]);
  chart.sow(spots.length ? spots : [[W / 2, H / 2]], step);
}
const frameEl = $("wall").parentNode;

/* ---------- connected apps ---------- */
const APPS = [["Expenses", "What did I spend this week?"], ["Calendar", "Am I free on Friday?"], ["Notes", "Save this to my trip notes"], ["Shop", "Which orders are late?"], ["Home", "Turn the heater off"], ["Your own app", "Anything your code can do"]];
const ADDRESS = "my-app.com/mcp", names = $("names"), wire = $("wire"), panels = [...$("panels").children], lookAt = $("look"), leaveEl = $("leave"), joinHead = document.querySelector(".apps h2"), joinWords = document.querySelector(".apps .intro p");
const css = (c) => `rgb(${c.join(" ")})`;
joinHead.innerHTML = split(joinHead.textContent);
names.innerHTML = APPS.map(([n], i) => `<button type="button" data-i="${i}">${n}</button>`).join("");
const WEEK = [180, 240, 310, 260, 620, 480, 250], DAYS = "MTWTFSS", MOST = 4, LUNCH = 180;
$("week").innerHTML = WEEK.map((v, i) => `<i${i === MOST ? ' class="most"' : ""} style="--tall:${v / 620};--n:${i}"><b></b>${DAYS[i]}</i>`).join("");
const today = $("week").lastElementChild, card = { said: "", sum: 0 };
function reply(said) {
  card.said = said;
  leaveEl.firstElementChild.textContent = said === "yes" ? "Added to Sunday." : said === "no" ? "Nothing was changed." : `Add ₹${LUNCH} to Expenses?`;
  leaveEl.classList.toggle("done", !!said); leaveEl.classList.toggle("yes", said === "yes");
  today.style.setProperty("--tall", (WEEK.at(-1) + (said === "yes" ? LUNCH : 0)) / 620);
}
$("yes").addEventListener("click", () => reply("yes")); $("no").addEventListener("click", () => reply("no"));
const peek = { i: -1, from: 0 };
let onApp = 5, spent = "", spin = 0, here = false;
const pickApp = (e) => { const b = e.target.closest("button"); if (!b) return; peek.i = +b.dataset.i; peek.from = scrollY; };
for (const on of ["pointerover", "focusin", "click"]) names.addEventListener(on, pickApp);
names.addEventListener("pointerout", (e) => { if (e.pointerType === "mouse") peek.i = -1; });
names.addEventListener("focusout", () => { peek.i = -1; });
const JOINS = 0.27, USES = 0.38, ASKS_FIRST = 0.66, ENDS_AT = 0.93;
function drawApps(p, dt = 0) {
  const now = eased >= scene.apps.top - 1;
  if (now !== here) { here = now; scene.apps.el.classList.toggle("here", here); }
  if (peek.i >= 0 && Math.abs(wasAt - peek.from) > H * 0.12) peek.i = -1;
  const step = p < USES ? "add" : "use", at = peek.i >= 0 ? "look" : step, asks = p > ASKS_FIRST, gone = through([ENDS_AT, 1], p);
  scrub(joinHead, calm ? 1 : clamp(p / 0.1), gone);
  joinWords.style.opacity = clamp(p / 0.06 - 0.8) * (1 - gone); $("panels").style.opacity = calm ? 1 - gone : clamp(p / 0.06 - 0.8) * (1 - gone);
  for (const el of panels) el.classList.toggle("off", el.dataset.at !== at);
  setText($("address"), calm ? ADDRESS : ADDRESS.slice(0, Math.round(ADDRESS.length * clamp((p - 0.07) / (JOINS - 0.11)))));
  panels[0].classList.toggle("joined", p > JOINS - 0.02 || calm);
  if (peek.i >= 0) setText(lookAt, APPS[peek.i][1]);
  setText($("wish"), asks ? `Add lunch, ₹${LUNCH}` : "What did I spend this week?");
  leaveEl.classList.toggle("off", !asks); leaveEl.parentNode.classList.toggle("asks", asks);
  if (!asks && card.said) reply("");
  const goal = step === "use" ? 2340 + (card.said === "yes" ? LUNCH : 0) : 0;
  card.sum = calm || Math.abs(goal - card.sum) < 1 ? goal : damp(card.sum, goal, dt, 6);
  const sum = rupees(card.sum);
  if (sum !== spent) { spent = sum; $("sum").textContent = sum; }
  spin = calm ? +(step === "use") : damp(spin, step === "use" ? 1 : 0, dt, 2.4);
  onApp = peek.i >= 0 ? peek.i : step === "add" ? (p > JOINS || calm ? 5 : -1) : 0;
}
const appsView = (t, c) => ({ mode: 1, scale: wide ? Math.min(0.56, aspect * 0.33) : Math.min(0.3, aspect * 0.5), gain: 0.95, x: wide ? aspect * 0.36 : 0, y: (W > 1100 ? 0.04 : wide ? 0.11 : W > 600 ? 0.24 : 0.15) + c.apps, yaw: spin * 0.75 + Math.sin(t * 0.2) * 0.16 * moves + spot.yaw * 0.5, rx: 0.72 + spot.rx * 0.6, beat: 0.3, rest: 0.95 });
function moveNames() {
  const box = scene.apps.el.firstElementChild.getBoundingClientRect(), inOrbit = ({ name }) => name === "apps" || name === "few", all = inOrbit(stage.to) && (stage.p > 0.85 || inOrbit(stage.from)) && here && box.top < 2 && box.top > -H * 0.12, v = stage.seen;
  const wides = all ? [...names.children].map((b) => b.offsetWidth) : [];
  [...names.children].forEach((b, i) => {
    const o = ORBIT[i], here = all && (i < 5 || (stage.to.name === "apps" && stage.p > 0.7)), p = here ? stage.project(o.at, v) : null, half = wides[i] / 2;
    b.style.opacity = here ? 1 : 0; b.style.pointerEvents = here ? "" : "none";
    b.classList.toggle("on", i === onApp);
    if (here) b.style.transform = `translate(${clamp(p.x - half, 6, W - half * 2 - 6).toFixed(1)}px, ${(p.y - box.top + o.size * v.scale * H * 0.5 * 1.1 + 4).toFixed(1)}px)`;
  });
  wire.style.opacity = all && onApp >= 0 ? 1 : 0;
  if (!all || onApp < 0) return;
  wire.style.color = css(ORBIT[onApp].pale);
  const path = Array.from({ length: 25 }, (_, k) => stage.project(link(onApp, 0.16 + (k / 24) * (0.84 - ORBIT[onApp].size / ORBIT[onApp].r)), v)).map((p) => [p.x, p.y - box.top]);
  wire.firstElementChild.setAttribute("d", "M" + path.map((p) => p.map((n) => n.toFixed(1)).join(" ")).join("L"));
  const u = calm ? 1 : 1 - Math.abs(((clock * 0.42) % 1) * 2 - 1), s = u * u * (3 - 2 * u) * 24, k = Math.min(23, Math.floor(s)), dot = wire.lastElementChild;
  dot.setAttribute("cx", mix(path[k][0], path[k + 1][0], s - k)); dot.setAttribute("cy", mix(path[k][1], path[k + 1][1], s - k));
}

/* ---------- the name, at the end: the dust gathers into it, then it is filled in ---------- */
const nameEl = document.querySelector(".end .name");
nameEl.querySelector("[aria-hidden]").innerHTML = document.querySelector(".logo span").innerHTML;
function setName() {
  const room = W - 2 * gutter(), g = document.createElement("canvas").getContext("2d"), font = (s) => `600 ${s}px ${LOGO}`;
  g.font = font(100);
  const raw = g.measureText("intelligent u").width / 100, size = Math.min(H * 0.5, room / (raw + 0.2)), w = Math.ceil(size * (raw + 0.4)), h = Math.ceil(size * 1.35), foot = size * 0.95, top = H * 0.4 - h / 2;
  g.font = font(size);
  const { fontBoundingBoxAscent: up, fontBoundingBoxDescent: down } = g.measureText("u"), line = size * 1.2;
  nameEl.style.cssText = `font-size:${size}px;line-height:${line}px;left:${(W - size * (raw + 0.2)) / 2}px;top:${scene.end.height - H + top + foot - (line + up - down) / 2}px`;
  if (!stage) return;
  const calmDown = clamp((size / 215) ** 1.3 * 1.15, 0.2, 1);
  return picture("name", w, h, (x) => {
    x.font = font(size); x.fillStyle = "#000"; x.fillText("intelligent u", 0, foot);
    const left = size * (raw + 0.045), thick = size * 0.115, tall = size * 0.5;
    x.fillStyle = "rgb(255,0,0)"; x.beginPath(); x.roundRect(left, foot - tall, thick, tall, thick / 2); x.fill();
    x.translate(left + thick / 2, foot - tall - size * 0.17); x.scale(size * 0.0155, size * 0.0155);
    x.fill(new Path2D("M0,-10C1.3,-1.3 1.3,-1.3 10,0C1.3,1.3 1.3,1.3 0,10C-1.3,1.3 -1.3,1.3 -10,0C-1.3,-1.3 -1.3,-1.3 0,-10Z"));
  }, (t, c) => ({ mode: 0, y: c.end }), { at: { x: (W - size * (raw + 0.2)) / 2, y: top }, calmDown });
}

/* ---------- every frame ---------- */
const foot = document.querySelector(".foot"), bar = document.querySelector(".bar"), inked = [bar, answer, tags];   // only these change with the sky
let last = 0, beat = 0.016, rest = false, moved = 0, wasAt = 0, eased = 0, dayNow = "", footWas = 1, clock = 0, introDone = false;
function wantAt(y) {
  const { apps, end } = scene;
  if (y < H * 0.42) return hero.want;
  if (y < H * 1.4) return "seed";
  if (late(y) && y < end.top - H * 0.78) return y < apps.top + (apps.height - H) * JOINS ? "few" : "apps";
  return late(y) ? "name" : "dust";
}
function frame(ms) {
  requestAnimationFrame(frame);
  const y = scrollY;
  if (y !== wasAt) { wasAt = y; moved = ms; }
  rest = !rest && beat < 0.0095 && ms - moved > 400;   // a fast screen gets every second frame while the page stands still
  if (rest) return;
  const dt = Math.min(1, (ms - last) / 1000);
  if (ms - moved < 400 && dt < 0.1) beat += (dt - beat) * 0.1;
  last = ms; clock += dt;
  eased = calm ? y : eased + (y - eased) * (1 - Math.exp(-dt * 14));
  if (Math.abs(eased - y) < 0.2) eased = y;
  pointer.x += (pointer.tx - pointer.x) * Math.min(1, dt * 3); pointer.y += (pointer.ty - pointer.y) * Math.min(1, dt * 3);
  if (!held) { spot.yaw *= Math.exp(-dt * 0.5); spot.push *= Math.exp(-dt * 0.7); }
  if (lit.far) lit.far = Math.min(9, lit.far + dt * (0.5 + lit.far * 1.5));

  const { show, apps, end } = scene, seen = (s) => y + H > s.top - 80 && y < s.top + s.height + 80;
  const shown = progress(show, eased);
  if (seen(show)) drawShow(shown, dt);
  moveDot(eased, shown); moveTitle(eased);
  const faint = clamp(1.25 - (y / H) * 5);
  if (faint !== footWas) { footWas = faint; foot.style.opacity = faint; foot.style.visibility = faint ? "" : "hidden"; }
  wall.prepare();
  if (seen(apps)) drawApps(progress(apps, eased), dt);
  const behind = !late(y) ? SKIES[lit.from === lit.to || lit.far > 0.9 ? lit.to : lit.from] : SKIES[dusk(y) > 0.6 ? "end" : "apps"], on = covered && y > show.top && y < show.top + show.height - H * 0.1;
  const day = on ? barDay : behind.day && (!!stage || !late(y));
  if (day !== dayNow) { dayNow = day; for (const el of inked) { el.classList.toggle("day", day); el.style.setProperty("--ink", day ? night : paper); } }
  if (stage) {
    const want = stage.shapes[wantAt(y)] ? wantAt(y) : "dust";
    if (introDone && want !== (stage.next?.name ?? stage.to.name)) stage.go(want, calm ? 0.001 : want === "dust" ? 1.5 : inHero() ? 2.1 : 1.2, /apps|few/.test(want + stage.to.name) && /apps|few/.test(stage.to.name) && /apps|few/.test(want) ? 0 : want === "seed" ? 0.45 : 1);
    if (introDone && inHero() && !hero.busy) {
      hero.wait -= dt;
      if (hero.auto && hero.wait <= 0) { hero.at = (hero.at + 1) % ORDER.length; ask(KNOWS[ORDER[hero.at]].ask, ORDER[hero.at]); }
    }
    const pinned = (s) => { const out = s.top + s.height - H; return y > out ? ((y - out) / H) * 2 : 0; };
    const turned = spot.yaw;
    spot.yaw += pointer.x * 0.16 * moves; spot.rx = spot.push - pointer.y * 0.1 * moves;
    stage.draw(dt, skyAt(y), {
      ready: introDone, hidden: covered && y >= show.top && y + H <= show.top + show.height,
      scroll: eased / H, y, apps: pinned(apps), end: ((y - (end.top + end.height - H)) / H) * 2,
    });
    if (seen(apps)) moveNames();
    nameEl.classList.toggle("lit", stage.to.name === "name" && stage.p > 0.72);
    if (tagged.length && inHero()) moveTags();
    spot.yaw = turned;
  }
}

// The first picture is there at once. The next ones are asked for, so one sees how it is done.
async function greet(words) {
  const me = ++turnNo, stale = () => me !== turnNo;
  hero.busy = true;
  chips.querySelector("[data-k=saturn]").setAttribute("aria-pressed", true);
  await Promise.all([known("saturn"), words]); if (stale()) return;
  const wait = LANDS - (clock - stop.drop);
  if (wait > 0) await pause(wait * 1000); else stop.hop = clock;
  if (stale()) return;
  hero.want = hero.shown = "saturn";
  if (inHero()) stage.burst("seed", "saturn", calm ? 0.001 : 2.3, 0.8);
  await pause(500); if (stale()) return;
  say(KNOWS.saturn.ask, KNOWS.saturn.said);
  await settled("saturn"); if (stale()) return;
  showTags("saturn");
  hero.busy = false; hero.wait = 4.5;
}
function arrange() {
  W = document.documentElement.clientWidth; H = innerHeight;
  fitTitle(); measure();
  stage?.resize();
  chart.layout();
  const box = chartEl.getBoundingClientRect(), frameBox = frameEl.getBoundingClientRect(), pin = press.parentNode.getBoundingClientRect(), d = Math.min(1.5, devicePixelRatio || 1);
  const stops = ENDS.map((s) => { const r = s.getBoundingClientRect(), half = s.offsetWidth / 2; return { x: r.left + r.width / 2 - pin.left, y: r.top + r.height / 2 - pin.top, r: half }; });
  at = { x: box.left - pin.left, y: box.top - pin.top, stops };
  const view = appsView(0, { apps: 0 });
  hub = [((view.x / aspect + 1) / 2) * W, ((1 - view.y) / 2) * H];
  const size = { w: W, h: press.clientHeight, left: frameBox.left - pin.left, top: frameBox.top - pin.top };
  demos.layout({ w: W, h: size.h, gut: gutter(), tall: !wide });
  wall.layout({ left: box.left - frameBox.left, top: box.top - frameBox.top }, size, hub);
  sowShout(pin);
  const sharp = Math.min(d, Math.sqrt(3.4e6 / (W * size.h)));
  over.width = W * sharp; over.height = size.h * sharp; inkOver.setTransform(sharp, 0, 0, sharp, 0, 0);
  AT.fly.slice(0, 4).forEach(([, b], i) => { $(`go-${STOPS[i]}`).style.top = `${(b + 0.15) * H}px`; });
  press.width = W * d; press.height = H * d; ink.setTransform(d, 0, 0, d, 0, 0);
  drawnAt = -1;
  drawShow(progress(scene.show, scrollY)); drawApps(progress(scene.apps, scrollY));
}
// The first time a kind of line, glow or fill is drawn, the graphics chip stops to prepare it. Do that now, too faint to see, not in the middle of a scroll.
async function rehearse() {
  const back = document.createElement("div");
  back.id = "rehearsal"; back.inert = true;
  const add = (s) => { const copy = s.el.cloneNode(false); copy.append(s.el.querySelector(".pin").cloneNode(true)); back.append(copy); return copy; };
  for (const fold of [0.5, 1.5, 2]) { chart.draw(fold, 1, () => Math.ceil(fold), "rehearsal"); const copy = add(scene.show); copy.className = `show${fold === 1.5 ? " pulling" : ""}`; copy.querySelectorAll(".demo").forEach((d) => d.classList.toggle("on", fold === 2)); }
  drawnAt = -1; drawShow(progress(scene.show, eased));
  const copy = add(scene.apps);
  for (const el of copy.querySelectorAll(".off")) el.classList.remove("off");
  copy.querySelector("#wire").style.opacity = 0.5;
  copy.querySelector("#wire path").setAttribute("d", "M0 0L90 40L180 60");
  const page = over.cloneNode(false), x = page.getContext("2d");
  x.setTransform(inkOver.getTransform()); back.append(page);
  document.body.append(back);
  for (let i = 0; i < 30; i++) { if (i < 20 && !flying) wall.fly(i >> 2, 0.2 + (i % 4) * 0.25, [0.5, 0.9], x, clock); await new Promise(requestAnimationFrame); }
  drawnAt = -1;
  back.remove();
}
const FONTS = [...[500, 650, 700, 800].map((w) => [`${w} 40px "Bricolage Grotesque"`, "Get"]), ['600 40px "Anek Devanagari"', "ui"]];
const named = (async () => {
  const css = $("fonts");
  if (css.media !== "all") await new Promise((done) => { css.addEventListener("load", done); css.addEventListener("error", done); });
})();
const loaded = async (list) => { await named; await Promise.all(list.map((f) => document.fonts.load(...f))); };
async function start() {
  demos = makeDemos();
  wall = makeWall($("wall"), chart);
  eased = wasAt = scrollY;
  // The headline waits only for its own font, while the graphics are set up.
  const words = Promise.race([loaded(FONTS.slice(0, 4)), new Promise((r) => setTimeout(r, 1400))]).then(() => {
    arrange();
    document.documentElement.classList.add("in");
    titled = true; stop.drop = clock;
  });
  await new Promise((r) => requestAnimationFrame(() => setTimeout(r)));
  try { stage = new Stage($("stage")); await stage.compiled(); }
  catch (error) { console.error(error); stage = undefined; document.documentElement.classList.add("still"); }
  arrange();
  if (stage) $("stage").addEventListener("webglcontextlost", () => location.reload());
  requestAnimationFrame((ms) => { last = ms; frame(ms); document.documentElement.classList.toggle("gl", !!stage); });
  if (stage) {
    introDone = true;
    if (inHero() && !turnNo && document.activeElement !== box) greet(words); else known("saturn");
    shape({ name: "few" }, appsView);
    shape({ name: "apps" }, appsView);
  }
  await words;
  let wait, was = [innerWidth, innerHeight];
  const letter = () => { arrange(); setName(); };
  addEventListener("resize", () => {
    clearTimeout(wait);
    wait = setTimeout(() => {
      const bar = innerWidth === was[0] && was[0] < 700 && Math.abs(innerHeight - was[1]) < 120;   // a phone's address bar
      if (!bar) { was = [innerWidth, innerHeight]; letter(); }
    }, 160);
  });
  if (stage) rehearse();
  await loaded(FONTS);
  letter();
  if (stage) for (const k of ORDER) known(k, false);
}
start();
}
