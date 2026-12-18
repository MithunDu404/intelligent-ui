// Ten kinds of visual, alive, each small enough to sit between two words.
"use strict";

const KINDS = [
  ["Flight", "paths", "globe"], ["Sheet", "music", "score"], ["Real", "molecules", "molecule"], ["Money", "flows", "sankey"], ["Moving", "graphs", "tangent"],
  ["Deep", "time", "strata"], ["Tangled", "networks", "network"], ["Solid", "shapes", "solid"], ["Step", "by step", "orbit"], ["Plain old", "bars", "bars"],
];

const grainTile = (() => {
  const c = Object.assign(document.createElement("canvas"), { width: 128, height: 128 }), x = c.getContext("2d"), d = x.createImageData(128, 128);
  for (let i = 0; i < 128 * 128; i++) { const v = Math.random() * 255; d.data.set([v, v, v, 26], i * 4); }
  x.putImageData(d, 0, 0);
  return c;
})();
const field = (x, w, h, stops, tilt = 0.5) => {
  const g = x.createLinearGradient(w * tilt, 0, w * (1 - tilt), h);
  stops.forEach((c, i) => g.addColorStop(i / (stops.length - 1), c));
  x.fillStyle = g; x.fillRect(0, 0, w, h);
};
const ring = (x, px, py, r) => { x.beginPath(); x.arc(px, py, r, 0, 7); };
const wave = (t) => 0.5 - 0.5 * Math.cos(t);

const PAINT = {
  globe(x, w, h, t, isLand) {
    field(x, w, h, ["#0f3f4a", "#2f7f88", "#f3b27c"], 0.35);
    const R = h * 0.74, cx = w * 0.5, cy = h * 0.92, yaw = -1.35 + Math.sin(t * 0.3) * 0.35, tip = 0.35;
    const see = ([a, b, c]) => { const X = Math.cos(yaw) * a + Math.sin(yaw) * c, Z = Math.cos(yaw) * c - Math.sin(yaw) * a; return [cx + X * R, cy - (Math.cos(tip) * b - Math.sin(tip) * Z) * R, Math.sin(tip) * b + Math.cos(tip) * Z]; };
    x.fillStyle = "#0b2f39"; ring(x, cx, cy, R); x.fill();
    x.fillStyle = "#ffe3bd";
    PAINT.soil ??= (() => { const out = []; for (let lat = -56; lat < 80; lat += 3) for (let lon = -180; lon < 180; lon += 3 / Math.cos((lat * Math.PI) / 180)) if (isLand(lon, lat)) out.push(onEarth(lon, lat)); return out; })();
    const s = Math.max(1.2, h / 130);
    for (const p of PAINT.soil) { const [a, b, z] = see(p); if (z > 0.02 && b < h) { x.globalAlpha = 0.25 + z * 0.75; x.fillRect(a - s / 2, b - s / 2, s, s); } }
    x.globalAlpha = 1; x.strokeStyle = "#ff8a4a"; x.lineWidth = h / 70; x.lineCap = "round";
    ["London", "Tokyo", "Sydney", "Nairobi"].forEach((n, k) => {
      const go = (t * 0.42 + k * 0.23) % 1.5;
      x.beginPath();
      for (let i = 0; i <= 30; i++) { const u = (i / 30) * Math.min(1, go), [a, b] = see(arc(onEarth(...PLACES.Delhi), onEarth(...PLACES[n]), Math.min(0.999, u + 0.0001))); i ? x.lineTo(a, b) : x.moveTo(a, b); }
      x.stroke();
    });
  },
  score(x, w, h, t) {
    field(x, w, h, ["#fff6e4", "#f7dfba", "#f0bf8f"], 0.3);
    const gap = h * 0.095, top = h * 0.3, ink = "#2a1c14";
    x.strokeStyle = ink; x.lineWidth = Math.max(1, h / 200);
    const bend = (px) => Math.sin(px / w * 3 + t * 0.7) * h * 0.03;
    for (let i = 0; i < 5; i++) { x.beginPath(); for (let px = 0; px <= w; px += 8) x.lineTo(px, top + i * gap + bend(px)); x.stroke(); }
    const on = Math.floor(t * 1.7) % 7;
    TUNE.forEach(([step], k) => {
      const px = w * (0.1 + k * 0.133), py = top + gap * (5 - step / 2) + bend(px) - (k === on ? h * 0.035 * wave((t * 1.7 % 1) * 6.28) : 0);
      x.fillStyle = k === on ? "#e8401a" : ink;
      x.save(); x.translate(px, py); x.rotate(-0.36); x.beginPath(); x.ellipse(0, 0, gap * 0.66, gap * 0.46, 0, 0, 7); x.fill(); x.restore();
      x.fillRect(px + gap * 0.5, py - gap * 3.3, gap * 0.13, gap * 3.2);
      if (step === 0) x.fillRect(px - gap, py - 1, gap * 2, Math.max(1, h / 200));
    });
  },
  molecule(x, w, h, t) {
    field(x, w, h, ["#ff6f43", "#f34a22", "#a32712"], 0.7);
    const a = t * 0.55, s = h * 0.118;
    const at = ATOMS.map(([e, px, py, pz]) => { const X = Math.cos(a) * px + Math.sin(a) * pz, Z = Math.cos(a) * pz - Math.sin(a) * px, p = 1 + Z * 0.05; return { e, x: w / 2 + X * s * p, y: h / 2 - py * s * p, z: Z, p }; });
    const things = [...at.map((q) => ({ z: q.z, q })), ...BONDS.map(([i, j, n]) => ({ z: (at[i - 1].z + at[j - 1].z) / 2 - 0.2, a: at[i - 1], b: at[j - 1], n }))].sort((m, n) => m.z - n.z);
    const tones = { C: ["#fff", "#cbb9ae", "#5d3c30"], N: ["#e6f5ff", "#62b1dd", "#164e72"], O: ["#fff1cf", "#ffc247", "#a35a06"], H: ["#fff", "#ffe9d6", "#d79a78"] };
    for (const { q, a: m, b: n, n: order } of things) {
      if (!q) { x.strokeStyle = "#ffe4d2"; x.lineWidth = s * (order === 2 ? 0.32 : 0.17); x.beginPath(); x.moveTo(m.x, m.y); x.lineTo(n.x, n.y); x.stroke(); continue; }
      const r = s * CPK[q.e][1] * 1.28 * q.p, g = x.createRadialGradient(q.x - r * 0.35, q.y - r * 0.4, r * 0.1, q.x, q.y, r);
      tones[q.e].forEach((c, i) => g.addColorStop(i / 2, c)); x.fillStyle = g; ring(x, q.x, q.y, r); x.fill();
    }
  },
  sankey(x, w, h, t) {
    field(x, w, h, ["#f9e3c2", "#f3c791"], 0.5);
    const left = [["#14535f", 0.5], ["#e8501f", 0.3], ["#d99a2b", 0.2]], right = [0.38, 0.27, 0.2, 0.15], tall = h * 0.74, pad = h * 0.05;
    let y0 = h * 0.08; const tops = left.map(([, v]) => { const y = y0; y0 += v * tall + pad; return y; });
    y0 = h * 0.06; const ends = right.map((v) => { const y = y0; y0 += v * tall + pad * 0.8; return y; });
    const used = [0, 0, 0, 0];
    left.forEach(([c, v], i) => {
      let from = tops[i];
      right.forEach((r, j) => {
        const thick = v * r * tall, b = ends[j] + used[j]; used[j] += thick;
        const sway = Math.sin(t * 1.1 + i + j) * h * 0.02;
        x.globalAlpha = 0.62; x.fillStyle = c; x.beginPath(); x.moveTo(w * 0.06, from); x.bezierCurveTo(w * 0.45, from + sway, w * 0.5, b + sway, w * 0.94, b); x.lineTo(w * 0.94, b + thick); x.bezierCurveTo(w * 0.5, b + thick + sway, w * 0.45, from + thick + sway, w * 0.06, from + thick); x.fill();
        x.globalAlpha = 0.9; x.fillStyle = "#fff6e6";
        const u = (t * 0.3 + i * 0.21 + j * 0.37) % 1, e = u * u * (3 - 2 * u);
        ring(x, w * (0.06 + 0.88 * u), from + (b - from) * e + thick / 2 + sway * 4 * u * (1 - u), Math.max(1, h / 90)); x.fill();
        from += thick;
      });
      x.globalAlpha = 1; x.fillStyle = c; x.fillRect(w * 0.03, tops[i], w * 0.03, v * tall);
    });
    x.globalAlpha = 1; x.fillStyle = "#3a2417"; right.forEach((v, j) => x.fillRect(w * 0.94, ends[j], w * 0.03, v * tall));
  },
  tangent(x, w, h, t) {
    field(x, w, h, ["#123c47", "#0d2a33"], 0.4);
    const f = (u) => Math.sin(u * 1.5) * 0.6 + Math.sin(u * 0.6 + 1) * 0.5, X = (u) => (u / 10) * w, Y = (v) => h * 0.52 - v * h * 0.3;
    x.fillStyle = "rgba(255,255,255,.2)"; for (let i = 1; i < 10; i++) for (let j = 1; j < 6; j++) x.fillRect((i / 10) * w, (j / 6) * h, 1.5, 1.5);
    const g = x.createLinearGradient(0, h * 0.1, 0, h); g.addColorStop(0, "rgba(255,160,96,.55)"); g.addColorStop(1, "rgba(255,160,96,0)");
    x.beginPath(); for (let u = 0; u <= 10; u += 0.1) x.lineTo(X(u), Y(f(u))); x.strokeStyle = "#fff1dc"; x.lineWidth = h / 55; x.stroke(); x.lineTo(w, h); x.lineTo(0, h); x.fillStyle = g; x.fill();
    const u = 5 + Math.sin(t * 0.7) * 3.6, m = (f(u + 0.01) - f(u - 0.01)) / 0.02;
    x.strokeStyle = "#ff7a3d"; x.lineWidth = h / 70; x.beginPath(); x.moveTo(X(u - 2.4), Y(f(u) - m * 2.4)); x.lineTo(X(u + 2.4), Y(f(u) + m * 2.4)); x.stroke();
    x.fillStyle = "#ff7a3d"; ring(x, X(u), Y(f(u)), h / 24); x.fill(); x.fillStyle = "#fff"; ring(x, X(u), Y(f(u)), h / 60); x.fill();
  },
  strata(x, w, h, t) {
    field(x, w, h, ["#f6d7a6", "#f0b277"], 0.5);
    const beds = ["#e9a264", "#d97945", "#b9512f", "#8e3a28", "#5f2d27", "#2f2430", "#15222b"];
    beds.forEach((c, i) => {
      const y = h * (0.2 + i * 0.118);
      x.fillStyle = c; x.beginPath(); x.moveTo(0, h);
      for (let px = 0; px <= w; px += 6) x.lineTo(px, y + Math.sin(px / w * (3 + i * 0.6) + i * 1.7 + t * (0.18 + i * 0.03)) * h * 0.035 + Math.sin(px / w * 13 + i) * h * 0.008);
      x.lineTo(w, h); x.fill();
    });
    x.strokeStyle = "#fff3de"; x.lineWidth = h / 110;
    const k = h * 0.56, px = w * 0.62; x.beginPath();
    for (let a = 0; a < 17; a += 0.15) { const r = (h * 0.011) * Math.exp(a * 0.145); x.lineTo(px + Math.cos(a + t * 0.12) * r, k + Math.sin(a + t * 0.12) * r); }
    x.stroke();
  },
  network(x, w, h, t) {
    field(x, w, h, ["#f7efe2", "#e6d9c5"], 0.5);
    PAINT.web ??= (() => { const r = rng(21), n = Array.from({ length: 26 }, (_, i) => ({ a: r() * 7, d: 0.12 + 0.88 * Math.sqrt(r()), s: i < 4 ? 2.4 - i * 0.3 : 0.6 + r() * 0.7, p: r() * 7, c: ["#14535f", "#e8501f", "#d99a2b"][i % 3] })); return { n, l: n.flatMap((_, i) => (i ? [[i, Math.floor(r() * Math.min(i, 4))], ...(r() < 0.35 ? [[i, Math.floor(r() * i)]] : [])] : [])) }; })();
    const spot = PAINT.web.n.map((n) => [w / 2 + Math.cos(n.a + t * 0.07) * n.d * w * 0.43 + Math.sin(t * 0.8 + n.p) * h * 0.02, h / 2 + Math.sin(n.a + t * 0.07) * n.d * h * 0.4 + Math.cos(t * 0.7 + n.p) * h * 0.02]);
    x.strokeStyle = "rgba(40,36,30,.34)"; x.lineWidth = h / 200; for (const [i, j] of PAINT.web.l) { x.beginPath(); x.moveTo(...spot[i]); x.lineTo(...spot[j]); x.stroke(); }
    PAINT.web.n.forEach((n, i) => { x.fillStyle = n.c; ring(x, ...spot[i], n.s * h * 0.026); x.fill(); });
  },
  solid(x, w, h, t) {
    field(x, w, h, ["#f4b184", "#ee7a4b", "#14535f"], 0.6);
    const g = (1 + Math.sqrt(5)) / 2, v = [[-1, g, 0], [1, g, 0], [-1, -g, 0], [1, -g, 0], [0, -1, g], [0, 1, g], [0, -1, -g], [0, 1, -g], [g, 0, -1], [g, 0, 1], [-g, 0, -1], [-g, 0, 1]];
    const f = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
    const [a, b] = [t * 0.5, 0.5 + Math.sin(t * 0.3) * 0.3], s = h * 0.2;
    const q = v.map(([X, Y, Z]) => { const X1 = Math.cos(a) * X + Math.sin(a) * Z, Z1 = Math.cos(a) * Z - Math.sin(a) * X; return [X1, Math.cos(b) * Y - Math.sin(b) * Z1, Math.sin(b) * Y + Math.cos(b) * Z1]; });
    x.fillStyle = "rgba(20,20,24,.22)"; x.beginPath(); x.ellipse(w / 2, h * 0.91, h * 0.33, h * 0.035, 0, 0, 7); x.fill();
    for (const face of f) {
      const [A, B, C] = face.map((i) => q[i]), n = [(B[1] - A[1]) * (C[2] - A[2]) - (B[2] - A[2]) * (C[1] - A[1]), (B[2] - A[2]) * (C[0] - A[0]) - (B[0] - A[0]) * (C[2] - A[2]), (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0])], len = Math.hypot(...n), out = n[0] * A[0] + n[1] * A[1] + n[2] * A[2] < 0 ? -1 : 1;
      if (n[2] * out < 0) continue;
      const lit = clamp(((-n[0] * 0.55 + n[1] * 0.65 + n[2] * 0.52) / len) * out, 0, 1);
      x.fillStyle = x.strokeStyle = `rgb(${ramp([hex("#0d2730"), hex("#1f6a75"), hex("#f2cf9f"), hex("#fff6e6")], lit * 0.98).map(Math.round)})`; x.lineWidth = 1;
      x.beginPath(); [A, B, C].forEach(([X, Y]) => x.lineTo(w / 2 + X * s, h * 0.47 - Y * s)); x.closePath(); x.fill(); x.stroke();
    }
  },
  orbit(x, w, h, t) {
    field(x, w, h, ["#0a1c24", "#17444f", "#e0784a"], 0.5);
    const turn = t * 0.8, cx = w * 0.3, cy = h * 0.5, d = w * 0.4, ex = cx + Math.cos(turn) * d * 0.95, ey = cy + Math.sin(turn) * h * 0.24;
    x.strokeStyle = "rgba(255,240,220,.35)"; x.setLineDash([h / 60, h / 40]); x.lineWidth = h / 160; x.beginPath(); x.ellipse(cx, cy, d * 0.95, h * 0.24, 0, 0, 7); x.stroke(); x.setLineDash([]);
    const earth = () => { const g = x.createRadialGradient(ex - (ex - cx) * 0.06, ey - (ey - cy) * 0.1, h * 0.01, ex, ey, h * 0.1), far = Math.hypot(ex - cx, ey - cy) || 1; x.fillStyle = "#0b2a33"; ring(x, ex, ey, h * 0.085); x.fill(); x.save(); ring(x, ex, ey, h * 0.085); x.clip(); x.fillStyle = "#8fd0d2"; ring(x, ex - ((ex - cx) / far) * h * 0.055, ey - ((ey - cy) / far) * h * 0.055, h * 0.088); x.fill(); x.restore(); };
    if (Math.sin(turn) < 0) earth();
    const g = x.createRadialGradient(cx, cy, 0, cx, cy, h * 0.5); g.addColorStop(0, "#fff3d6"); g.addColorStop(0.3, "#ffc37e"); g.addColorStop(0.34, "rgba(255,140,70,.45)"); g.addColorStop(1, "rgba(255,120,60,0)"); x.fillStyle = g; ring(x, cx, cy, h * 0.5); x.fill();
    if (Math.sin(turn) >= 0) earth();
  },
  bars(x, w, h, t) {
    field(x, w, h, ["#f5f0e6", "#eadfcd"], 0.5);
    MONTHS.forEach(([, v], i) => {
      const tall = (v / 1840) * h * 0.78 * (0.94 + 0.06 * Math.sin(t * 1.4 + i * 0.7)), bw = (w * 0.86) / 8, g = x.createLinearGradient(0, h - tall, 0, h);
      (i === BEST ? ["#f2431c", "#ffc894"] : ["#1d3a44", "#8ba2a6"]).forEach((c, k) => g.addColorStop(k, c));
      x.fillStyle = g; x.fillRect(w * 0.07 + i * bw + bw * 0.14, h - tall, bw * 0.72, tall);
    });
  },
};

function makeKinds(list, isLand) {
  list.innerHTML = KINDS.map(([a, b]) => `<li><span class="word">${a}</span><span class="pane"><canvas aria-hidden="true"></canvas></span><span class="word">${b}</span></li>`).join("");
  const rows = [...list.children].map((li, i) => ({ li, canvas: li.querySelector("canvas"), paint: PAINT[KINDS[i][2]], w: 0 }));
  const paint = (r, t) => {
    const x = r.canvas.getContext("2d"), { w, h, d } = r;
    x.setTransform(d, 0, 0, d, 0, 0); x.globalAlpha = 1;
    r.paint(x, w, h, t, isLand);
    x.setTransform(1, 0, 0, 1, 0, 0); x.globalCompositeOperation = "overlay"; x.fillStyle = x.createPattern(grainTile, "repeat"); x.fillRect(0, 0, r.canvas.width, r.canvas.height); x.globalCompositeOperation = "source-over";
  };
  let pointed = null, pointedAt = 0;
  const point = (e) => { pointed = rows.find((r) => r.li === e.target.closest("li")) ?? null; pointedAt = scrollY; };
  list.addEventListener("pointermove", point, { passive: true });
  list.addEventListener("pointerdown", point, { passive: true });
  list.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse") pointed = null; });
  return {
    layout() {
      rows.forEach((r) => {
        r.d = Math.min(2, devicePixelRatio || 1);
        r.li.classList.add("sizing", "on");
        r.w = r.canvas.parentNode.clientWidth; r.h = r.canvas.parentNode.clientHeight;
        r.li.classList.toggle("on", !!r.on);
        r.li.getBoundingClientRect(); r.li.classList.remove("sizing");
        r.canvas.width = r.w * r.d; r.canvas.height = r.h * r.d; paint(r, 2);
      });
    },
    draw(t) {
      if (Math.abs(scrollY - pointedAt) > innerHeight * 0.12) pointed = null;
      const mid = innerHeight * 0.5;
      let best = null, near = Infinity;
      for (const r of rows) { const b = r.li.getBoundingClientRect(), d = Math.abs(b.top + b.height / 2 - mid); r.seen = b.bottom > 0 && b.top < innerHeight; if (d < near) [near, best] = [d, r]; }
      const on = pointed ?? best;
      for (const r of rows) { if (r.on !== (r === on)) { r.on = r === on; r.li.classList.toggle("on", r.on); if (!r.on) r.left = t; } if (r.seen && (r.on || t - r.left < 0.9)) paint(r, t); }
    },
    rows,
  };
}
