// One set of marks that folds from bars to a line, loses July, curls into a ring and unrolls into a ranking.
"use strict";

const MONTHS = [["Jan", 620], ["Feb", 910], ["Mar", 1840], ["Apr", 1320], ["May", 1110], ["Jun", 980], ["Jul", 240], ["Aug", 1260]];
const JULY = 6, BEST = 2;
const num = (n) => Math.round(n).toLocaleString("en-US");
const KEPT = MONTHS.reduce((n, [, v], i) => n + (i === JULY ? 0 : v), 0);
const ASKS = [
  { say: "How did signups go this year?", answer: "March was the best month, with 1,840 signups." },
  { say: "Make it a line", answer: "They climb fast to March, then ease off, with one hole in July." },
  { say: "Leave out July", answer: `Without July the year adds up to ${num(KEPT)}.` },
  { say: "Show it as shares", answer: `March alone is ${Math.round((1840 / KEPT) * 100)}% of those signups.` },
  { say: "Now the biggest first", answer: "March, April, August. Then it thins out." },
];
const SVG = "http://www.w3.org/2000/svg";

function makeChart(svg) {
  const el = (tag, at = {}, into = svg) => { const e = document.createElementNS(SVG, tag); for (const k in at) e.setAttribute(k, at[k]); into.append(e); return e; };
  const defs = el("defs");
  const area = el("linearGradient", { id: "area", x1: 0, y1: 0, x2: 0, y2: 1 }, defs);
  for (const [o, c, a] of [[0, "#ff7a45", 0.5], [0.5, "#ffb37a", 0.22], [1, "#ffd9b0", 0]]) el("stop", { offset: o, "stop-color": c, "stop-opacity": a }, area);
  const sun = el("linearGradient", { id: "lit", gradientUnits: "userSpaceOnUse", x1: 0, x2: 0 }, defs);
  for (const [o, c] of [[0, "#f2431c"], [0.45, "#ff7d46"], [1, "#ffc894"]]) el("stop", { offset: o, "stop-color": c }, sun);
  const ink = el("linearGradient", { id: "dust", gradientUnits: "userSpaceOnUse", x1: 0, x2: 0 }, defs);
  for (const [o, c] of [[0, "#1d2b33"], [1, "#6f858c"]]) el("stop", { offset: o, "stop-color": c }, ink);
  const speck = el("pattern", { id: "speck", width: 7, height: 7, patternUnits: "userSpaceOnUse" }, defs);
  for (const [x, y, r] of [[1.2, 1.5, 0.6], [4.8, 3.2, 0.5], [2.6, 5.6, 0.45], [6.2, 6.1, 0.35]]) el("circle", { cx: x, cy: y, r, fill: "#fff", opacity: 0.5 }, speck);

  const grid = el("g", { class: "grid" }), under = el("path", { fill: "url(#area)" }), line = el("path", { class: "thread" });
  const marks = MONTHS.map(([name], i) => {
    const g = el("g", { class: "mark", tabindex: -1 });
    return { g, i, body: el("path", { fill: i === BEST ? "url(#lit)" : "url(#dust)" }, g), grain: el("path", { fill: "url(#speck)" }, g), name: el("text", { class: "name" }, g), value: el("text", { class: "value" }, g) };
  });
  marks.forEach((m) => { m.name.textContent = MONTHS[m.i][0]; });
  let W = 0, H = 0, box = {}, states = [];

  // Every mark is one bendable bar: where its middle is, length, thickness, the way it faces, how far it is bent, its corners.
  const slab = (x0, y0, x1, y1) => ({ x: (x0 + x1) / 2, y: (y0 + y1) / 2, long: x1 - x0, thick: y1 - y0, face: 0, bend: 0, round: 3 });
  const dot = (x, y, r) => ({ x, y, long: r * 2, thick: r * 2, face: 0, bend: 0, round: r });
  const slice = (cx, cy, r0, r1, a0, a1) => {
    const a = (a0 + a1) / 2, r = (r0 + r1) / 2, face = a + Math.PI / 2;
    return { x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r, long: (a1 - a0) * r, thick: r1 - r0, face: face > Math.PI ? face - Math.PI * 2 : face, bend: a1 - a0, round: 3 };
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
    W = svg.clientWidth; H = svg.clientHeight;
    svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    const small = W < 620;
    box = { l: small ? 8 : 64, r: W - (small ? 8 : 24), t: small ? 34 : 46, b: H - 38 };
    sun.setAttribute("y1", box.t); sun.setAttribute("y2", box.b); ink.setAttribute("y1", box.t); ink.setAttribute("y2", box.b);
    const top = 2000, y = (v) => box.b - (v / top) * (box.b - box.t), step = (n) => (box.r - box.l) / n;
    const at = (k, n) => box.l + step(n) * (k + 0.5), wide = step(8) * (small ? 0.68 : 0.62);
    const rank = MONTHS.map((_, i) => i).filter((i) => i !== JULY).sort((a, b) => MONTHS[b][1] - MONTHS[a][1]);
    const seat = (i) => (i > JULY ? i - 1 : i);
    const cx = (box.l + box.r) / 2, cy = (box.t + box.b) / 2 - 4, R = Math.min((box.r - box.l) * (small ? 0.37 : 0.46), (H - 70) / 2), r = R * 0.6;
    const bar = small ? 46 : 70, unit = (box.r - box.l - bar - (small ? 62 : 90)) / 1840, row = (box.b - box.t + 34) / 7;
    let turn = -Math.PI / 2;
    const arcs = MONTHS.map(([, v], i) => { const w = i === JULY ? 0 : (v / KEPT) * Math.PI * 2, a = turn; turn += w; return [a, turn]; });
    const gone = (x, yy) => ({ shape: dot(x, yy, 0.1), mid: [x, yy], show: 0 });
    states = [
      MONTHS.map(([, v], i) => ({ shape: slab(at(i, 8) - wide / 2, y(v), at(i, 8) + wide / 2, box.b), mid: [at(i, 8), y(v)], name: [at(i, 8), box.b + 25], value: [at(i, 8), y(v) - 13], show: 1 })),
      MONTHS.map(([, v], i) => ({ shape: dot(at(i, 8), y(v), small ? 6 : 8), mid: [at(i, 8), y(v)], name: [at(i, 8), box.b + 25], value: [at(i, 8), y(v) - 25], show: 1 })),
      MONTHS.map(([, v], i) => (i === JULY ? gone(at(6, 8), box.b + 70) : { shape: dot(at(seat(i), 7), y(v), small ? 6 : 8), mid: [at(seat(i), 7), y(v)], name: [at(seat(i), 7), box.b + 25], value: [at(seat(i), 7), y(v) - 25], show: 1 })),
      MONTHS.map(([, v], i) => {
        if (i === JULY) return gone(cx, cy);
        const [a0, a1] = arcs[i], a = (a0 + a1) / 2, gap = 0.012, out = i === BEST ? R * 0.05 : 0, [ox, oy] = [Math.cos(a) * out, Math.sin(a) * out], far = R + (small ? 22 : 34);
        return { shape: slice(cx + ox, cy + oy, r, R, a0 + gap, a1 - gap), mid: [cx + (Math.cos(a) * (R + r)) / 2, cy + (Math.sin(a) * (R + r)) / 2], name: [cx + Math.cos(a) * far, cy + Math.sin(a) * far + 5], value: [cx + ox + (Math.cos(a) * (R + r)) / 2, cy + oy + (Math.sin(a) * (R + r)) / 2 + 5], show: 1, share: (v / KEPT) * 100 };
      }),
      MONTHS.map(([, v], i) => {
        if (i === JULY) return gone(box.l + bar, box.b);
        const k = rank.indexOf(i), y0 = box.t - 22 + k * row, thick = row * 0.68, x1 = box.l + bar + v * unit;
        return { shape: slab(box.l + bar, y0, x1, y0 + thick), mid: [x1, y0 + thick / 2], name: [box.l + bar / 2 - 6, y0 + thick / 2 + 5], value: [x1 + (small ? 27 : 36), y0 + thick / 2 + 6], show: 1 };
      }),
    ];
    grid.replaceChildren();
    for (const v of [0, 500, 1000, 1500, 2000]) {
      el("line", { x1: box.l, x2: box.r, y1: y(v), y2: y(v) }, grid);
      if (!small) el("text", { x: box.l - 14, y: y(v) + 5, "text-anchor": "end" }, grid).textContent = num(v);
    }
  }

  const mix = (a, b, t) => a + (b - a) * t, pair = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t)];
  const ease = (t) => (t < 0.5 ? 8 * t ** 4 : 1 - (-2 * t + 2) ** 4 / 2);
  /** `at` 0 to 4 is the state, between them the fold; `grow` raises the first bars from the ground. */
  function draw(at, grow) {
    if (!W) return;
    const from = Math.min(4, Math.floor(at)), to = Math.min(4, from + 1), raw = at - from, spots = [];
    const weight = (k) => Math.max(0, 1 - Math.abs(at - k));
    marks.forEach(({ g, i, body, grain, name, value }) => {
      const t = ease(Math.max(0, Math.min(1, raw * 1.42 - (i / 8) * 0.42))), A = states[from][i], B = states[to][i];
      const up = ease(Math.max(0, Math.min(1, grow * 1.6 - (i / 8) * 0.6)));
      const bar = Object.fromEntries(Object.keys(A.shape).map((k) => [k, mix(A.shape[k], B.shape[k], t)]));
      if (up < 1) { bar.thick *= up; bar.y = box.b - bar.thick / 2; }
      const d = outline(bar);
      body.setAttribute("d", d); grain.setAttribute("d", d);
      const mid = pair(A.mid, B.mid, t); if (up < 1) mid[1] = box.b + (mid[1] - box.b) * up;
      if (i !== JULY || (at < 1.5)) spots.push(mid);
      g.style.opacity = mix(A.show, B.show, t);
      const put = (node, key) => { const [p, q] = [A[key] ?? A.mid, B[key] ?? B.mid], [x, y] = pair(p, q, t); node.setAttribute("x", x.toFixed(1)); node.setAttribute("y", (up < 1 && key === "value" ? box.b + (y - box.b) * up : y).toFixed(1)); };
      put(name, "name"); put(value, "value");
      const share = weight(3) > 0.5;
      value.textContent = share ? `${Math.round(((i === JULY ? 0 : MONTHS[i][1]) / KEPT) * 100)}%` : num(MONTHS[i][1] * up);
      value.classList.toggle("inside", share);
      name.style.opacity = from > 1 && t > 0 && t < 1 ? Math.max(0, Math.abs(t * 2 - 1) * 1.6 - 0.6) : 1;
      value.style.opacity = Math.min(name.style.opacity, up * 6);
    });
    const thread = Math.min(1, weight(1) + weight(2)) * (at > 0.35 ? Math.min(1, (at - 0.35) / 0.4) : 0) * Math.max(0, 1 - Math.max(0, at - 2) * 1.5);
    const path = "M" + spots.map((p) => p.map((v) => v.toFixed(1)).join(" ")).join("L");
    line.setAttribute("d", path); line.style.opacity = thread;
    under.setAttribute("d", `${path}L${spots.at(-1)[0].toFixed(1)} ${box.b}L${spots[0][0].toFixed(1)} ${box.b}Z`); under.style.opacity = at > 2 ? 0.001 : thread;
    grid.style.opacity = Math.max(0, 1 - Math.max(0, at - 2) * 2.4);
  }
  return { layout, draw };
}
