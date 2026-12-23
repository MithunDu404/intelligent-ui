// One set of marks that folds from bars to a line and curls into a ring of shares.
"use strict";

const MONTHS = [["Jan", 620], ["Feb", 910], ["Mar", 1840], ["Apr", 1320], ["May", 1110], ["Jun", 980], ["Jul", 240], ["Aug", 1260]];
const BEST = 2, LOW = 6, TOTAL = MONTHS.reduce((n, [, v]) => n + v, 0);
const SLICES = [INK.night, INK.sea, INK.sun, INK.mist, INK.night, INK.glow, INK.sea, INK.mist];
// The marks in each of the three colours the chart stands on: the plain ones, the best one, the words.
const ON = [{ plain: INK.night, hot: INK.paper, words: INK.night }, { plain: INK.paper, hot: INK.sun, words: INK.paper }, { words: INK.night }];
const inkOn = (tone, i) => (tone === 2 ? SLICES[i] : i === BEST ? ON[tone].hot : ON[tone].plain);
const num = (n) => Math.round(n).toLocaleString("en-US");
const ASKS = [
  { say: "How did signups go?", answer: "March was the best month, with 1,840." },
  { say: "Make it a line", answer: "They climb to March, then ease off, with a dip in July." },
  { say: "Show the shares", answer: `March alone is ${Math.round((1840 / TOTAL) * 100)}%.` },
];
const SVG = "http://www.w3.org/2000/svg";

function makeChart(svg) {
  const el = (tag, at = {}, into = svg) => { const e = document.createElementNS(SVG, tag); for (const k in at) e.setAttribute(k, at[k]); into.append(e); return e; };
  const grid = el("g", { class: "grid" }), under = el("path", { fill: INK.sea }), line = el("path", { class: "thread" });
  const marks = MONTHS.map(([name], i) => {
    const g = el("g", { class: "mark" });
    return { g, i, body: el("path", {}, g), name: el("text", { class: "name" }, g), value: el("text", { class: "value" }, g) };
  });
  marks.forEach((m) => { m.name.textContent = MONTHS[m.i][0]; });
  let W = 0, H = 0, box = {}, states = [], drawn = "", ring = {};

  // Every mark is one bendable bar: where its middle is, length, thickness, the way it faces, how far it is bent, its corners.
  const slab = (x0, y0, x1, y1) => ({ x: (x0 + x1) / 2, y: (y0 + y1) / 2, long: x1 - x0, thick: y1 - y0, face: 0, bend: 0, round: 4 });
  const dot = (x, y, r) => ({ x, y, long: r * 2, thick: r * 2, face: 0, bend: 0, round: r });
  const slice = (cx, cy, r0, r1, a0, a1) => {
    const a = (a0 + a1) / 2, r = (r0 + r1) / 2, face = a + Math.PI / 2;
    return { x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r, long: (a1 - a0) * r, thick: r1 - r0, face: face > Math.PI ? face - Math.PI * 2 : face, bend: a1 - a0, round: 4 };
  };
  function outline({ x, y, long, thick, face, bend, round }) {
    const r = Math.min(round, long / 2, thick / 2), [u1, v1] = [long / 2 - r, thick / 2 - r], flat = [];
    const corner = (u, v, from) => { for (let k = 0; k <= 5; k++) { const a = from + (k / 5) * (Math.PI / 2); flat.push([u + Math.cos(a) * r, v + Math.sin(a) * r]); } };
    for (let k = 0; k <= 14; k++) flat.push([u1 - (k / 14) * 2 * u1, v1 + r]);
    corner(-u1, v1, Math.PI / 2); corner(-u1, -v1, Math.PI);
    for (let k = 0; k <= 14; k++) flat.push([-u1 + (k / 14) * 2 * u1, -v1 - r]);
    corner(u1, -v1, -Math.PI / 2); corner(u1, v1, 0);
    const [c, s] = [Math.cos(face), Math.sin(face)];
    return "M" + flat.map(([u, v]) => {
      let [px, py] = [u, -v];
      if (bend > 1e-3) { const R = long / bend, a = u / R; px = (R + v) * Math.sin(a); py = R - (R + v) * Math.cos(a); }
      return `${(x + c * px - s * py).toFixed(1)} ${(y + s * px + c * py).toFixed(1)}`;
    }).join("L") + "Z";
  }

  function layout() {
    W = svg.clientWidth; H = svg.clientHeight; drawn = "";
    svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    const small = W < 620;
    box = { l: small ? 4 : 64, r: W - (small ? 4 : 24), t: small ? 34 : 52, b: H - 42 };
    const top = 2000, y = (v) => box.b - (v / top) * (box.b - box.t), step = (box.r - box.l) / 8;
    const at = (k) => box.l + step * (k + 0.5), wide = step * (small ? 0.74 : 0.68);
    const cx = W / 2, cy = H / 2 - 4, R = Math.min(W * (small ? 0.36 : 0.46), (H - 70) / 2), r = R * 0.52;
    ring = { x: cx, y: cy, R };
    let turn = -Math.PI / 2;
    const arcs = MONTHS.map(([, v]) => { const a = turn; turn += (v / TOTAL) * Math.PI * 2; return [a, turn]; });
    states = [
      MONTHS.map(([, v], i) => ({ shape: slab(at(i) - wide / 2, y(v), at(i) + wide / 2, box.b), mid: [at(i), y(v)], name: [at(i), box.b + 30], value: [at(i), y(v) - 14] })),
      MONTHS.map(([, v], i) => ({ shape: dot(at(i), y(v), small ? (i === BEST ? 10 : 7) : i === BEST ? 18 : 11), mid: [at(i), y(v)], name: [at(i), box.b + 30], value: [at(i) + (i < 2 ? -14 : i === 3 || i === 4 ? (small ? 20 : 12) : 0), i === LOW ? y(v) + 40 : y(v) - 30] })),
      arcs.map(([a0, a1], i) => { const a = (a0 + a1) / 2, far = R + (small ? 22 : 36) + (i === LOW ? 14 : 0), on = (R + r) / 2; return { shape: slice(cx, cy, r, R, a0 + GAP, a1 - GAP), mid: [cx + Math.cos(a) * on, cy + Math.sin(a) * on], name: [cx + Math.cos(a) * far, cy + Math.sin(a) * far + 5], value: [cx + Math.cos(a) * on, cy + Math.sin(a) * on + 6] }; }),
    ];
    grid.replaceChildren();
    for (const v of [0, 500, 1000, 1500, 2000]) el("line", { x1: box.l, x2: box.r, y1: y(v), y2: y(v) }, grid);
  }

  const mix = (a, b, t) => a + (b - a) * t, pair = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t)];
  const ease = (t) => (t < 0.5 ? 8 * t ** 4 : 1 - (-2 * t + 2) ** 4 / 2);
  /** `at` 0 to 2 is the state, between them the fold; `grow` raises the first bars from the ground; `tone` says which of the three colours is behind a place. */
  function draw(at, grow, tone, key) {
    if (!W || drawn === `${at} ${grow} ${key}`) return;
    drawn = `${at} ${grow} ${key}`;
    const from = Math.min(2, Math.floor(at)), to = Math.min(2, from + 1), raw = at - from, spots = [], share = at > 1.5;
    marks.forEach(({ i, body, name, value }) => {
      const t = ease(clamp(raw * 1.42 - (i / 8) * 0.42)), A = states[from][i], B = states[to][i], up = ease(clamp(grow * 1.6 - (i / 8) * 0.6));
      const bar = Object.fromEntries(Object.keys(A.shape).map((k) => [k, mix(A.shape[k], B.shape[k], t)]));
      if (up < 1) { bar.thick *= up; bar.y = box.b - bar.thick / 2; }
      body.setAttribute("d", outline(bar)); body.style.opacity = grow < 1 ? 0 : 1;
      const mid = pair(A.mid, B.mid, t); if (up < 1) mid[1] = box.b + (mid[1] - box.b) * up;
      spots.push(mid); body.setAttribute("fill", inkOn(tone(...mid), i));
      const put = (node, key) => { const [x, y] = pair(A[key], B[key], t); node.setAttribute("fill", share && key === "value" ? ([INK.night, INK.sea].includes(SLICES[i]) ? INK.paper : INK.night) : ON[tone(x, y)].words); node.setAttribute("x", x.toFixed(1)); node.setAttribute("y", (up < 1 && key === "value" ? box.b + (y - box.b) * up : y).toFixed(1)); };
      put(name, "name"); put(value, "value");
      if (i === LOW) name.textContent = share ? `${MONTHS[i][0]} ${Math.round((MONTHS[i][1] / TOTAL) * 100)}%` : MONTHS[i][0];   // its slice is too thin for a number
      value.textContent = share ? `${Math.round((MONTHS[i][1] / TOTAL) * 100)}%` : num(MONTHS[i][1] * up);
      name.style.opacity = from === 1 && t > 0 && t < 1 ? Math.max(0, Math.abs(t * 2 - 1) * 1.6 - 0.6) : 1;
      value.style.opacity = share && i === LOW ? 0 : Math.min(name.style.opacity, clamp((grow - 0.84) / 0.1));
    });
    const thread = at > 0.35 ? Math.min(1, (at - 0.35) / 0.4) * clamp(1 - (at - 1) * 2.2) : 0;
    const path = "M" + spots.map((p) => p.map((v) => v.toFixed(1)).join(" ")).join("L");
    line.setAttribute("d", path); line.style.opacity = thread;
    under.setAttribute("d", `${path}L${spots.at(-1)[0].toFixed(1)} ${box.b}L${spots[0][0].toFixed(1)} ${box.b}Z`); under.style.opacity = thread;
    grid.style.color = ON[tone(W / 2, H / 2)].words; grid.style.opacity = clamp(1 - (at - 1) * 2.4);
  }
  const across = () => (W < 620 ? 3 : 5), pile = (i) => Math.ceil(MONTHS[i][1] / (W < 620 ? 24 : 22) / across()) * across();
  const night = hex(INK.night);
  let grains = [], grain = 8;
  function sow(spots, size) {
    const count = total(), chosen = Array.from({ length: count }, (_, k) => spots[Math.floor((k / count) * spots.length)]).sort((a, b) => a[0] - b[0]);
    let from = 0;
    grain = size * 0.47;
    grains = MONTHS.map((_, i) => chosen.slice(from, (from += pile(i))).sort((a, b) => b[1] - a[1]));
  }
  const total = () => MONTHS.reduce((n, _, i) => n + pile(i), 0);
  /** `born` 0 to 1: the dots take the letters' place. `q` 0 to 1: they fall and pile up into the first bars. */
  function rain(x, born, q) {
    states[0].forEach(({ shape }, i) => {
      const n = pile(i), wide = across(), w = shape.long / wide, h = shape.thick / (n / wide), left = shape.x - shape.long / 2, hot = hex(inkOn(0, i)), plain = inkOn(0, i) === INK.night;
      x.fillStyle = INK.night;
      for (let k = 0; k < n; k++) {
        const odd = Math.sin(i * 91.7 + k * 47.3) * 0.5 + 0.5, u = clamp((q * 1.9 - (k / n) * 0.62 - i * 0.035 - odd * 0.07) / 0.5), [gx, gy] = grains[i][k];
        const fall = u < 0.72 ? (u / 0.72) ** 2 : 1 - 0.07 * Math.sin(((u - 0.72) / 0.28) * Math.PI), land = box.b - (Math.floor(k / wide) + 0.5) * h, over = Math.min(1, u * 1.38);
        const px = mix(gx, left + (k % wide + 0.5) * w, over * over * (3 - 2 * over)), py = mix(gy, land, fall) - Math.sin(Math.PI * Math.min(1, u * 2.2)) * H * 0.07 * odd;
        const fill = ease(clamp((q - 0.8) / 0.2)), r = mix(grain * born, Math.min(w, h, 34) * 0.43, over), a = mix(r, w / 2 + 0.4, fill), b = mix(r, h / 2 + 0.4, fill);
        if (!plain) x.fillStyle = `rgb(${blend(night, hot, over)})`;
        x.beginPath(); x.roundRect(px - a, py - b, a * 2, b * 2, mix(r, 0, fill)); x.fill();
      }
    });
  }
  return { layout, draw, rain, sow, total, get ring() { return ring; } };
}
const GAP = 0.014;
/** The ring again, for a canvas: the same slices, so one can stand in for the other. */
function paintRing(x, { x: cx, y: cy, R }) {
  let a = -Math.PI / 2;
  MONTHS.forEach(([, v], i) => {
    const to = a + (v / TOTAL) * Math.PI * 2;
    x.fillStyle = SLICES[i]; x.beginPath(); x.arc(cx, cy, R, a + GAP, to - GAP); x.arc(cx, cy, R * 0.52, to - GAP, a + GAP, true); x.fill();
    a = to;
  });
}
