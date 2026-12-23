// A wall of ten living pictures, and the camera that flies through it.
"use strict";

const KINDS = [["globe", "Flights"], ["score", "Sheet music"], ["molecule", "Molecules"], ["tangent", "Graphs"], ["ring", "Charts"], ["solid", "3D shapes"], ["network", "Networks"], ["orbit", "Space"], ["loan", "Calculators"], ["strata", "Deep time"]];

const field = (x, w, h, color) => { x.fillStyle = color; x.fillRect(0, 0, w, h); };
const ring = (x, px, py, r) => { x.beginPath(); x.arc(px, py, r, 0, 7); };

const PAINT = {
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

// van Wijk and Nuij, "Smooth and efficient zooming and panning". A view is [x, y, width seen].
function flight([x0, y0, w0], [x1, y1, w1], bend = 1.3) {
  const far = Math.hypot(x1 - x0, y1 - y0), sq = bend * bend, side = (w, sign) => { const b = (w1 * w1 - w0 * w0 + sign * sq * sq * far * far) / (2 * w * sq * far); return Math.log(Math.sqrt(b * b + 1) - b); };
  const r0 = side(w0, 1), long = (side(w1, -1) - r0) / bend;
  return (t) => {
    const s = bend * t * long + r0, u = (w0 / (sq * far)) * (Math.cosh(r0) * Math.tanh(s) - Math.sinh(r0));
    return [x0 + u * (x1 - x0), y0 + u * (y1 - y0), (w0 * Math.cosh(r0)) / Math.cosh(s)];
  };
}

const STOPS = ["globe", "score", "loan", "molecule", "orbit"];

function makeWall(list, chart) {
  const linked = (kind, name) => (DEMOS[kind] ? `<a href="#go-${kind}">${name}</a>` : `<span>${name}</span>`);
  list.innerHTML = KINDS.map(([kind, name]) => `<li class="${kind}"><canvas aria-hidden="true"></canvas>${linked(kind, name)}</li>`).join("");
  const tiles = [...list.children].map((li, i) => ({ li, canvas: li.firstElementChild, kind: KINDS[i][0], at: -1 })), tile = (kind) => tiles.find((r) => r.kind === kind), ring = tile("ring"), moving = tiles.filter((r) => r !== ring);
  let pointed = null, near = { x: 0, y: 0, from: 1 }, middle = [0, 0], paths = [], room = { w: 1, h: 1, left: 0, top: 0 };
  list.addEventListener("pointerover", (e) => { pointed = moving.find((r) => r.li === e.target.closest("li")) ?? null; });
  list.addEventListener("pointerleave", () => { pointed = null; });
  const draw = (r, x, w, h, t, open) => (DEMOS[r.kind] ? DEMOS[r.kind].paint(x, w, h, t, open) : PAINT[r.kind](x, w, h, t));
  const paint = (r, t) => {
    const x = r.canvas.getContext("2d");
    x.setTransform(r.d, 0, 0, r.d, 0, 0); x.globalAlpha = 1; r.at = t;
    draw(r, x, r.w, r.h, t, 0);
  };
  return {
    /** Where the ring's tile must start so that its ring lies exactly on the chart's, and the camera's way through the wall. `hub` is where the sun must end. */
    layout(svg, size, hub) {
      room = size;
      for (const r of tiles) {
        [r.x, r.y, r.w, r.h] = [r.li.offsetLeft, r.li.offsetTop, r.li.offsetWidth, r.li.offsetHeight]; r.at = -1;
        if (r !== ring) { r.d = Math.min(2, (devicePixelRatio || 1) * 1.6);  r.canvas.width = r.w * r.d; r.canvas.height = r.h * r.d; }
      }
      const { x, y, R } = chart.ring, small = Math.min(ring.w, ring.h) * 0.4;
      near = { from: R / small, x: svg.left + x - (ring.x + ring.w / 2), y: svg.top + y - (ring.y + ring.h / 2) };
      ring.d = Math.min(1800 / ring.w, near.from * Math.min(1.5, devicePixelRatio || 1));
      ring.canvas.width = ring.w * ring.d; ring.canvas.height = ring.h * ring.d;
      const g = ring.canvas.getContext("2d"); g.scale(ring.d, ring.d); g.translate(ring.w / 2, ring.h / 2); g.scale(small / R, small / R); g.translate(-x, -y); paintRing(g, chart.ring);
      middle = [ring.x + ring.w / 2, ring.y + ring.h / 2];
      const { w: W, h: H, left, top } = room, space = tile("orbit"), sun = [space.x + space.w / 2, space.y + space.h / 2];
      const far = 1.06 * Math.max(...[hub[0], W - hub[0]].map((v) => v / (space.w / 2)), ...[hub[1] + 90, H - hub[1]].map((v) => v / (space.h / 2)));
      const views = STOPS.map((k) => { const r = tile(k); return k === "orbit" ? [sun[0] - (hub[0] - W / 2) / far, sun[1] - (hub[1] - H / 2) / far, W / far] : [r.x + r.w / 2, r.y + r.h / 2, W / (1.02 * Math.max(W / r.w, H / r.h))]; });
      paths = views.map((v, i) => flight(i ? views[i - 1] : [W / 2 - left, H / 2 - top, W], v));
    },
    /** 0: the ring alone, as large as the chart was. 1: the whole wall. */
    pull(q) {
      const left = 1 - q, k = near.from ** left;
      list.style.transform = q >= 1 ? "none" : `translate(${(near.x * left + middle[0] * (1 - k)).toFixed(2)}px, ${(near.y * left + middle[1] * (1 - k)).toFixed(2)}px) scale(${k.toFixed(4)})`;
    },
    // The two pictures of a flight are drawn afresh at every size: a scaled tile would be blurred.
    fly(leg, u, opens, x, t) {
      const { w: W, h: H, left, top } = room, [cx, cy, wide] = paths[leg](u * u * (3 - 2 * u)), k = W / wide, roll = Math.sin(Math.PI * u) * [0.03, -0.05, 0.06, -0.05, 0][leg];
      list.style.transform = `translate(${(W / 2 - left).toFixed(2)}px, ${(H / 2 - top).toFixed(2)}px) rotate(${roll.toFixed(4)}rad) scale(${k.toFixed(4)}) translate(${(-cx).toFixed(2)}px, ${(-cy).toFixed(2)}px)`;
      x.clearRect(0, 0, W, H);
      x.save(); x.translate(W / 2, H / 2); x.rotate(roll); x.translate(-W / 2, -H / 2);
      for (const [i, open] of [[leg - 1, opens[0]], [leg, opens[1]]]) {
        const r = i >= 0 && tile(STOPS[i]);
        if (!r) continue;
        const [X, Y, w, h] = [W / 2 + (r.x - cx) * k, H / 2 + (r.y - cy) * k, r.w * k, r.h * k];
        if (X > W * 1.1 || Y > H * 1.1 || X + w < -W * 0.1 || Y + h < -H * 0.1) continue;
        x.save(); x.beginPath(); x.rect(X, Y, w, h); x.clip(); x.translate(lerp(X, 0, open), lerp(Y, 0, open));
        draw(r, x, lerp(w, W, open), lerp(h, H, open), t, open);
        x.restore();
      }
      x.restore();
    },
    // As many pictures as fit in 3 ms, the one that waited longest first. The two of a flight are drawn by `fly`.
    draw(t, leg) {
      const start = performance.now();
      if (pointed && t - pointed.at > 0.012) paint(pointed, t);
      for (const r of moving.filter((r) => r !== pointed && (r.at < 0 || t - r.at > 0.03) && (leg < 0 || (r.kind !== STOPS[leg] && r.kind !== STOPS[leg - 1]))).sort((a, b) => a.at - b.at)) { paint(r, t); if (performance.now() - start > 3) break; }
    },
    prepare() { const r = moving.find((r) => r.at < 0); if (r) paint(r, 2); },
  };
}
