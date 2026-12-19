// A wall of ten living pictures.
"use strict";

const KINDS = [["globe", "Flights"], ["score", "Sheet music"], ["molecule", "Molecules"], ["tangent", "Graphs"], ["ring", "Charts"], ["solid", "3D shapes"], ["network", "Networks"], ["orbit", "Space"], ["sankey", "Money"], ["strata", "Deep time"]];

const field = (x, w, h, color) => { x.fillStyle = color; x.fillRect(0, 0, w, h); };
const ring = (x, px, py, r) => { x.beginPath(); x.arc(px, py, r, 0, 7); };
const wave = (t) => 0.5 - 0.5 * Math.cos(t);

const PAINT = {
  globe(x, w, h, t, isLand) {
    field(x, w, h, INK.mist);
    const R = h * 0.74, cx = w * 0.5, cy = h * 0.92, yaw = -1.35 + Math.sin(t * 0.3) * 0.35, tip = 0.35;
    const see = ([a, b, c]) => { const X = Math.cos(yaw) * a + Math.sin(yaw) * c, Z = Math.cos(yaw) * c - Math.sin(yaw) * a; return [cx + X * R, cy - (Math.cos(tip) * b - Math.sin(tip) * Z) * R, Math.sin(tip) * b + Math.cos(tip) * Z]; };
    x.fillStyle = INK.sea; ring(x, cx, cy, R); x.fill();
    x.fillStyle = INK.paper;
    PAINT.soil ??= (() => { const out = []; for (let lat = -56; lat < 80; lat += 3.6) for (let lon = -180; lon < 180; lon += 3.6 / Math.cos((lat * Math.PI) / 180)) if (isLand(lon, lat)) out.push(onEarth(lon, lat)); return out; })();
    const s = Math.max(2.4, h / 58);
    for (const p of PAINT.soil) { const [a, b, z] = see(p); if (z > 0.02 && b < h) { const r = s * (0.45 + z * 0.75); x.fillRect(a - r / 2, b - r / 2, r, r); } }
    x.strokeStyle = INK.sun; x.lineWidth = h / 48; x.lineCap = "round";
    ["London", "Tokyo", "Sydney", "Nairobi"].forEach((n, k) => {
      const go = (t * 0.42 + k * 0.23) % 1.5;
      x.beginPath();
      for (let i = 0; i <= 30; i++) { const u = (i / 30) * Math.min(1, go), [a, b] = see(arc(onEarth(...PLACES.Delhi), onEarth(...PLACES[n]), Math.min(0.999, u + 0.0001))); i ? x.lineTo(a, b) : x.moveTo(a, b); }
      x.stroke();
    });
  },
  score(x, w, h, t) {
    field(x, w, h, INK.sun);
    const gap = h * 0.095, top = h * 0.3, ink = INK.night;
    x.strokeStyle = ink; x.lineWidth = Math.max(1, h / 200);
    const bend = (px) => Math.sin(px / w * 3 + t * 0.7) * h * 0.03;
    for (let i = 0; i < 5; i++) { x.beginPath(); for (let px = 0; px <= w; px += 8) x.lineTo(px, top + i * gap + bend(px)); x.stroke(); }
    const on = Math.floor(t * 1.7) % 7;
    TUNE.forEach(([step], k) => {
      const px = w * (0.1 + k * 0.133), py = top + gap * (5 - step / 2) + bend(px) - (k === on ? h * 0.035 * wave((t * 1.7 % 1) * 6.28) : 0);
      x.fillStyle = k === on ? INK.paper : ink;
      x.save(); x.translate(px, py); x.rotate(-0.36); x.beginPath(); x.ellipse(0, 0, gap * 0.66, gap * 0.46, 0, 0, 7); x.fill(); x.restore();
      x.fillRect(px + gap * 0.5, py - gap * 3.3, gap * 0.13, gap * 3.2);
      if (step === 0) x.fillRect(px - gap, py - 1, gap * 2, Math.max(1, h / 200));
    });
  },
  molecule(x, w, h, t) {
    field(x, w, h, INK.night);
    const a = t * 0.55, s = h * 0.118;
    const at = ATOMS.map(([e, px, py, pz]) => { const X = Math.cos(a) * px + Math.sin(a) * pz, Z = Math.cos(a) * pz - Math.sin(a) * px, p = 1 + Z * 0.05; return { e, x: w / 2 + X * s * p, y: h / 2 - py * s * p, z: Z, p }; });
    const things = [...at.map((q) => ({ z: q.z, q })), ...BONDS.map(([i, j, n]) => ({ z: (at[i - 1].z + at[j - 1].z) / 2 - 0.2, a: at[i - 1], b: at[j - 1], n }))].sort((m, n) => m.z - n.z);
    const tones = { C: [INK.paper, "#ffffff"], N: [INK.sea, INK.mist], O: [INK.sun, INK.glow], H: [INK.glow, INK.paper] };
    for (const { q, a: m, b: n, n: order } of things) {
      if (!q) { x.strokeStyle = INK.sea; x.lineWidth = s * (order === 2 ? 0.32 : 0.17); x.beginPath(); x.moveTo(m.x, m.y); x.lineTo(n.x, n.y); x.stroke(); continue; }
      const r = s * CPK[q.e][1] * 1.28 * q.p;
      x.fillStyle = tones[q.e][0]; ring(x, q.x, q.y, r); x.fill();
      x.fillStyle = tones[q.e][1]; ring(x, q.x - r * 0.32, q.y - r * 0.36, r * 0.3); x.fill();
    }
  },
  sankey(x, w, h, t) {
    field(x, w, h, INK.sea);
    const left = [[INK.paper, 0.5], [INK.sun, 0.3], [INK.glow, 0.2]], right = [0.38, 0.27, 0.2, 0.15], tall = h * 0.74, pad = h * 0.05;
    let y0 = h * 0.08; const tops = left.map(([, v]) => { const y = y0; y0 += v * tall + pad; return y; });
    y0 = h * 0.06; const ends = right.map((v) => { const y = y0; y0 += v * tall + pad * 0.8; return y; });
    const used = [0, 0, 0, 0];
    left.forEach(([c, v], i) => {
      let from = tops[i];
      right.forEach((r, j) => {
        const thick = v * r * tall, b = ends[j] + used[j]; used[j] += thick;
        const sway = Math.sin(t * 1.1 + i + j) * h * 0.02;
        x.globalAlpha = 0.88; x.fillStyle = c; x.beginPath(); x.moveTo(w * 0.06, from); x.bezierCurveTo(w * 0.45, from + sway, w * 0.5, b + sway, w * 0.94, b); x.lineTo(w * 0.94, b + thick); x.bezierCurveTo(w * 0.5, b + thick + sway, w * 0.45, from + thick + sway, w * 0.06, from + thick); x.fill();
        x.globalAlpha = 1; x.fillStyle = INK.night;
        const u = (t * 0.3 + i * 0.21 + j * 0.37) % 1, e = u * u * (3 - 2 * u);
        ring(x, w * (0.06 + 0.88 * u), from + (b - from) * e + thick / 2 + sway * 4 * u * (1 - u), Math.max(1, h / 90)); x.fill();
        from += thick;
      });
      x.globalAlpha = 1; x.fillStyle = c; x.fillRect(w * 0.03, tops[i], w * 0.03, v * tall);
    });
    x.globalAlpha = 1; x.fillStyle = INK.night; right.forEach((v, j) => x.fillRect(w * 0.94, ends[j], w * 0.03, v * tall));
  },
  tangent(x, w, h, t) {
    field(x, w, h, INK.glow);
    const f = (u) => Math.sin(u * 1.5) * 0.6 + Math.sin(u * 0.6 + 1) * 0.5, X = (u) => (u / 10) * w, Y = (v) => h * 0.52 - v * h * 0.3;
    x.fillStyle = "rgb(6 40 46 / .35)"; for (let i = 1; i < 10; i++) for (let j = 1; j < 6; j++) x.fillRect((i / 10) * w, (j / 6) * h, 1.5, 1.5);
    x.beginPath(); for (let u = 0; u <= 10; u += 0.1) x.lineTo(X(u), Y(f(u))); x.lineTo(w, h); x.lineTo(0, h); x.fillStyle = "#ff9d52"; x.fill();
    x.beginPath(); for (let u = 0; u <= 10; u += 0.1) x.lineTo(X(u), Y(f(u))); x.strokeStyle = INK.night; x.lineWidth = h / 30; x.stroke();
    const u = 5 + Math.sin(t * 0.7) * 3.6, m = (f(u + 0.01) - f(u - 0.01)) / 0.02;
    x.strokeStyle = INK.paper; x.lineWidth = h / 45; x.beginPath(); x.moveTo(X(u - 2.4), Y(f(u) - m * 2.4)); x.lineTo(X(u + 2.4), Y(f(u) + m * 2.4)); x.stroke();
    x.fillStyle = INK.sun; ring(x, X(u), Y(f(u)), h / 18); x.fill(); x.fillStyle = INK.paper; ring(x, X(u), Y(f(u)), h / 60); x.fill();
  },
  strata(x, w, h, t) {
    field(x, w, h, INK.mist);
    const beds = [INK.paper, INK.glow, "#ff8a48", INK.sun, "#d9430f", INK.sea, INK.night];
    beds.forEach((c, i) => {
      const y = h * (0.2 + i * 0.118);
      x.fillStyle = c; x.beginPath(); x.moveTo(0, h);
      for (let px = 0; px <= w; px += 6) x.lineTo(px, y + Math.sin(px / w * (3 + i * 0.6) + i * 1.7 + t * (0.18 + i * 0.03)) * h * 0.035 + Math.sin(px / w * 13 + i) * h * 0.008);
      x.lineTo(w, h); x.fill();
    });
    x.strokeStyle = INK.paper; x.lineWidth = h / 70;
    const k = h * 0.56, px = w * 0.62; x.beginPath();
    for (let a = 0; a < 17; a += 0.15) { const r = (h * 0.011) * Math.exp(a * 0.145); x.lineTo(px + Math.cos(a + t * 0.12) * r, k + Math.sin(a + t * 0.12) * r); }
    x.stroke();
  },
  network(x, w, h, t) {
    field(x, w, h, INK.paper);
    PAINT.web ??= (() => { const r = rng(21), n = Array.from({ length: 26 }, (_, i) => ({ a: r() * 7, d: 0.12 + 0.88 * Math.sqrt(r()), s: i < 4 ? 2.4 - i * 0.3 : 0.6 + r() * 0.7, p: r() * 7, c: [INK.night, INK.sun, INK.sea][i % 3] })); return { n, l: n.flatMap((_, i) => (i ? [[i, Math.floor(r() * Math.min(i, 4))], ...(r() < 0.35 ? [[i, Math.floor(r() * i)]] : [])] : [])) }; })();
    const spot = PAINT.web.n.map((n) => [w / 2 + Math.cos(n.a + t * 0.07) * n.d * w * 0.43 + Math.sin(t * 0.8 + n.p) * h * 0.02, h / 2 + Math.sin(n.a + t * 0.07) * n.d * h * 0.4 + Math.cos(t * 0.7 + n.p) * h * 0.02]);
    x.strokeStyle = "rgb(6 40 46 / .4)"; x.lineWidth = h / 130; for (const [i, j] of PAINT.web.l) { x.beginPath(); x.moveTo(...spot[i]); x.lineTo(...spot[j]); x.stroke(); }
    PAINT.web.n.forEach((n, i) => { x.fillStyle = n.c; ring(x, ...spot[i], n.s * h * 0.032); x.fill(); });
  },
  solid(x, w, h, t) {
    field(x, w, h, INK.sea);
    const g = (1 + Math.sqrt(5)) / 2, v = [[-1, g, 0], [1, g, 0], [-1, -g, 0], [1, -g, 0], [0, -1, g], [0, 1, g], [0, -1, -g], [0, 1, -g], [g, 0, -1], [g, 0, 1], [-g, 0, -1], [-g, 0, 1]];
    const f = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
    const [a, b] = [t * 0.5, 0.5 + Math.sin(t * 0.3) * 0.3], s = h * 0.2;
    const q = v.map(([X, Y, Z]) => { const X1 = Math.cos(a) * X + Math.sin(a) * Z, Z1 = Math.cos(a) * Z - Math.sin(a) * X; return [X1, Math.cos(b) * Y - Math.sin(b) * Z1, Math.sin(b) * Y + Math.cos(b) * Z1]; });
    x.fillStyle = "rgb(6 40 46 / .35)"; x.beginPath(); x.ellipse(w / 2, h * 0.91, h * 0.33, h * 0.035, 0, 0, 7); x.fill();
    for (const face of f) {
      const [A, B, C] = face.map((i) => q[i]), n = [(B[1] - A[1]) * (C[2] - A[2]) - (B[2] - A[2]) * (C[1] - A[1]), (B[2] - A[2]) * (C[0] - A[0]) - (B[0] - A[0]) * (C[2] - A[2]), (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0])], len = Math.hypot(...n), out = n[0] * A[0] + n[1] * A[1] + n[2] * A[2] < 0 ? -1 : 1;
      if (n[2] * out < 0) continue;
      const lit = clamp(((-n[0] * 0.55 + n[1] * 0.65 + n[2] * 0.52) / len) * out, 0, 1);
      x.fillStyle = x.strokeStyle = `rgb(${ramp(inks("#b8380c", "sun", "glow", "paper"), lit * 0.98).map(Math.round)})`; x.lineWidth = 1;
      x.beginPath(); [A, B, C].forEach(([X, Y]) => x.lineTo(w / 2 + X * s, h * 0.47 - Y * s)); x.closePath(); x.fill(); x.stroke();
    }
  },
  orbit(x, w, h, t) {
    field(x, w, h, INK.night);
    const turn = t * 0.8, cx = w * 0.5, cy = h * 0.5, d = Math.min(w * 0.44, h * 0.95), ex = cx + Math.cos(turn) * d * 0.95, ey = cy + Math.sin(turn) * h * 0.24;
    x.strokeStyle = INK.mist; x.setLineDash([h / 60, h / 40]); x.lineWidth = h / 160; x.beginPath(); x.ellipse(cx, cy, d * 0.95, h * 0.24, 0, 0, 7); x.stroke(); x.setLineDash([]);
    const earth = () => { const far = Math.hypot(ex - cx, ey - cy) || 1; x.fillStyle = INK.sea; ring(x, ex, ey, h * 0.085); x.fill(); x.save(); ring(x, ex, ey, h * 0.085); x.clip(); x.fillStyle = INK.mist; ring(x, ex - ((ex - cx) / far) * h * 0.055, ey - ((ey - cy) / far) * h * 0.055, h * 0.088); x.fill(); x.restore(); };
    if (Math.sin(turn) < 0) earth();
    x.fillStyle = INK.glow; ring(x, cx, cy, h * 0.15); x.fill();
    x.beginPath(); for (let r = 0; r < 4; r++) for (let k = 0; k < 28; k++) { const a = ((k + (r % 2) / 2) / 28) * 6.2832 + t * 0.12, far = h * (0.185 + r * 0.04), s = h * (0.0135 - r * 0.003); x.moveTo(cx + Math.cos(a) * far + s, cy + Math.sin(a) * far); x.arc(cx + Math.cos(a) * far, cy + Math.sin(a) * far, s, 0, 7); } x.fill();
    if (Math.sin(turn) >= 0) earth();
  },
};

function makeWall(list, chart) {
  let isLand = null;
  landAt().then((land) => { isLand = land; });
  list.innerHTML = KINDS.map(([kind, name]) => `<li class="${kind}"><canvas aria-hidden="true"></canvas><span>${name}</span></li>`).join("");
  const tiles = [...list.children].map((li, i) => ({ li, canvas: li.firstElementChild, kind: KINDS[i][0], at: -1 })), ring = tiles.find((r) => r.kind === "ring"), space = tiles.find((r) => r.kind === "orbit"), moving = tiles.filter((r) => r !== ring);
  let pointed = null, near = { x: 0, y: 0, from: 1 }, middle = [0, 0], far = 5;
  list.addEventListener("pointerover", (e) => { pointed = moving.find((r) => r.li === e.target.closest("li")) ?? null; });
  list.addEventListener("pointerleave", () => { pointed = null; });
  const paint = (r, t) => {
    if (r.kind === "globe" && !isLand) return;
    const x = r.canvas.getContext("2d");
    x.setTransform(r.d, 0, 0, r.d, 0, 0); x.globalAlpha = 1; r.at = t;
    PAINT[r.kind](x, r.w, r.h, t, isLand);
  };
  return {
    /** Where the ring's tile must start so that its ring lies exactly on the chart's. */
    layout(svg) {
      for (const r of tiles) {
        [r.x, r.y, r.w, r.h] = [r.li.offsetLeft, r.li.offsetTop, r.li.offsetWidth, r.li.offsetHeight]; r.at = -1;
        if (r !== ring) { r.d = Math.min(1.5, devicePixelRatio || 1) * (r === space ? 2 : 1); r.canvas.width = r.w * r.d; r.canvas.height = r.h * r.d; }
      }
      const { x, y, R } = chart.ring, small = Math.min(ring.w, ring.h) * 0.4;
      near = { from: R / small, x: svg.left + x - (ring.x + ring.w / 2), y: svg.top + y - (ring.y + ring.h / 2) };
      ring.d = Math.min(1800 / ring.w, near.from * Math.min(1.5, devicePixelRatio || 1));
      ring.canvas.width = ring.w * ring.d; ring.canvas.height = ring.h * ring.d;
      const g = ring.canvas.getContext("2d"); g.scale(ring.d, ring.d); g.translate(ring.w / 2, ring.h / 2); g.scale(small / R, small / R); g.translate(-x, -y); paintRing(g, chart.ring);
      middle = [ring.x + ring.w / 2, ring.y + ring.h / 2]; list.style.transformOrigin = `${middle[0]}px ${middle[1]}px`;
    },
    /** 0: the ring alone, as large as the chart was. 1: the whole wall. */
    pull(q) {
      const left = 1 - q;
      list.style.transform = q >= 1 ? "none" : `translate(${(near.x * left).toFixed(2)}px, ${(near.y * left).toFixed(2)}px) scale(${(near.from ** left).toFixed(4)})`;
    },
    /** 0: the whole wall. 1: so far into the picture of space that it is all there is, its sun at `to`. */
    dive(e, to, [w, h]) {
      const sun = [space.x + space.w / 2, space.y + space.h / 2];
      far = 1.06 * Math.max(...[to[0], w - to[0]].map((v) => v / (space.w / 2)), ...[to[1] + 90, h - to[1]].map((v) => v / (space.h / 2)));
      const k = far ** e, at = sun.map((v, i) => v + (to[i] - v) * e - middle[i] - (v - middle[i]) * k);
      list.style.transform = `translate(${at[0].toFixed(2)}px, ${at[1].toFixed(2)}px) scale(${k.toFixed(4)})`;
    },
    // As many pictures as fit in 3 ms, the one that waited longest first.
    draw(t) {
      const start = performance.now();
      if (pointed && t - pointed.at > 0.012) paint(pointed, t);
      for (const r of moving.filter((r) => r !== pointed && (r.at < 0 || t - r.at > 0.03)).sort((a, b) => a.at - b.at)) { paint(r, t); if (performance.now() - start > 3) break; }
    },
    prepare() { const r = moving.find((r) => r.at < 0); if (r) paint(r, 2); },
  };
}
