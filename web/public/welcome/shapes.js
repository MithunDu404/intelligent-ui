// What the dust can become. Every shape is COUNT points in random order, so drawing fewer only thins it.
"use strict";

const rng = (seed) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const blend = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const ramp = (stops, t) => { const x = Math.max(0, Math.min(0.9999, t)) * (stops.length - 1), i = Math.floor(x); return blend(stops[i], stops[i + 1], x - i); };
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));

function cloud(each, seed = 7) {
  const pos = new Float32Array(COUNT * 4), col = new Uint8Array(COUNT * 4), rand = rng(seed);
  for (let i = 0; i < COUNT; i++) {
    const { at, size = 1, color, light = 1, beat = 0 } = each(rand, i);
    pos.set([at[0], at[1], at[2], size], i * 4);
    col.set([color[0] * light, color[1] * light, color[2] * light, beat * 255].map((v) => clamp(v, 0, 255)), i * 4);
  }
  return { pos, col };
}
const onBall = (rand) => { const y = rand() * 2 - 1, a = rand() * Math.PI * 2, r = Math.sqrt(1 - y * y); return [Math.cos(a) * r, y, Math.sin(a) * r]; };

/** Radii in planet radii (60,268 km), from the rings' real edges in km. */
function saturn() {
  const K = 60268, rings = [[74658, 92000, 0.2], [92000, 117580, 1], [117580, 122170, 0.035], [122170, 136775, 0.62]];
  const thick = (km) => {
    const ring = rings.find(([a, b]) => km >= a && km < b);
    if (!ring || Math.abs(km - 133589) < 260) return 0;
    const fine = 0.72 + 0.28 * Math.sin(km / 410) * Math.sin(km / 1130 + 2) + 0.16 * Math.sin(km / 173);
    return ring[2] * clamp(fine, 0.15, 1);
  };
  const body = [hex("#9c6b43"), hex("#e2b683"), hex("#f6dfb6"), hex("#dba76c"), hex("#f9e9cb"), hex("#cf9a63"), hex("#f1d3a0"), hex("#a97e58")];
  const ice = [hex("#8d8172"), hex("#f3e4c8"), hex("#fff6e2"), hex("#cfc6b6")];
  return cloud((rand) => {
    if (rand() < 0.44) {
      const n = onBall(rand), band = (n[1] + 1) / 2 + 0.012 * Math.sin(n[1] * 60);
      return { at: [n[0], n[1] * 0.902, n[2]], size: 1.3, color: ramp(body, band), light: 0.9 + rand() * 0.2, beat: 1 };
    }
    let km, dense;
    do { km = Math.sqrt(74658 ** 2 + rand() * (136775 ** 2 - 74658 ** 2)); dense = thick(km); } while (rand() > dense);
    const a = rand() * Math.PI * 2, r = km / K;
    return { at: [Math.cos(a) * r, (rand() - 0.5) * 0.006, Math.sin(a) * r], size: 0.62 + rand() * 0.5, color: ramp(ice, (km - 74658) / 62117), light: 0.45 + 0.6 * dense, beat: 0 };
  });
}

const onEarth = (lon, lat, r = 1) => { const [a, b] = [(lon * Math.PI) / 180, (lat * Math.PI) / 180]; return [Math.cos(b) * Math.sin(a) * r, Math.sin(b) * r, Math.cos(b) * Math.cos(a) * r]; };
const PLACES = { Delhi: [77.2, 28.6], London: [-0.1, 51.5], Tokyo: [139.7, 35.7], Sydney: [151.2, -33.9], Nairobi: [36.8, -1.3] };
const arc = (a, b, t, lift = 0.34) => {
  const dot = a[0] * b[0] + a[1] * b[1] + a[2] * b[2], w = Math.acos(dot), [p, q] = [Math.sin((1 - t) * w) / Math.sin(w), Math.sin(t * w) / Math.sin(w)];
  const up = 1.006 + lift * (w / Math.PI) * 4 * t * (1 - t);
  return a.map((v, i) => (v * p + b[i] * q) * up);
};
async function landAt() {
  const img = new Image(); img.src = LAND; await img.decode();
  const c = Object.assign(document.createElement("canvas"), { width: 720, height: 360 }), x = c.getContext("2d", { willReadFrequently: true });
  x.drawImage(img, 0, 0);
  const d = x.getImageData(0, 0, 720, 360).data;
  return (lon, lat) => d[(Math.min(359, Math.floor((90 - lat) * 2)) * 720 + (Math.floor((lon + 180) * 2) % 720)) * 4] > 127;
}
function globe(isLand) {
  const ends = ["London", "Tokyo", "Sydney", "Nairobi"].map((n) => onEarth(...PLACES[n])), home = onEarth(...PLACES.Delhi);
  const soil = [hex("#f2d9ae"), hex("#e9c694"), hex("#f7ead2")], sea = hex("#4f7f8c"), hot = hex("#ff8a4a");
  return cloud((rand) => {
    const u = rand();
    if (u < 0.13) {
      const k = Math.floor(rand() * 4), t = rand(), at = arc(home, ends[k], t), j = 0.005;
      return { at: at.map((v) => v + (rand() - 0.5) * j), size: 0.8, color: hot, light: 0.42, beat: clamp(0.02 + t * 0.97) };
    }
    if (u < 0.16) {
      const c = [home, ...ends][Math.floor(rand() * 5)], j = onBall(rand), r = 0.02 * Math.sqrt(rand());
      return { at: c.map((v, i) => v * 1.006 + j[i] * r), size: 1, color: hex("#ffd9b8"), light: 1 };
    }
    const wet = u < 0.27;
    for (;;) {
      const n = onBall(rand), lat = (Math.asin(n[1]) * 180) / Math.PI, lon = (Math.atan2(n[0], n[2]) * 180) / Math.PI;
      if (isLand(lon, lat) === wet) continue;
      return wet ? { at: n, size: 0.75, color: sea, light: 0.8 } : { at: n, size: 0.98, color: ramp(soil, rand()), light: 0.72 + rand() * 0.3 };
    }
  });
}

const TURN = (2 * Math.PI) / 0.66;
const strand = (y, which, r = 0.44) => { const a = y * TURN + which * 2.35; return [Math.cos(a) * r, y, Math.sin(a) * r]; };
function dna() {
  const [A, B] = [hex("#57c3bd"), hex("#ff8f52")], bases = [hex("#d8efe9"), hex("#ffd9bd"), hex("#f3e6c9"), hex("#b9dbe0")], long = 2.9;
  const rungs = Math.round((long * 2) / (0.66 / 10.5));
  return cloud((rand) => {
    if (rand() < 0.56) {
      const which = rand() < 0.5 ? 0 : 1, y = (rand() * 2 - 1) * long, p = strand(y, which), n = onBall(rand);
      const flat = [0.03, 0.05, 0.03];
      return { at: p.map((v, i) => v + n[i] * flat[i]), size: 1.1, color: which ? B : A, light: 0.6 + 0.5 * (n[1] * 0.5 + 0.5), beat: (y / long + 1) * 0.49 + 0.01 };
    }
    const k = Math.floor(rand() * rungs), y = -long + (k / rungs) * 2 * long, t = rand(), [p, q] = [strand(y, 0), strand(y, 1)], n = onBall(rand);
    return { at: p.map((v, i) => v + (q[i] - v) * t + n[i] * 0.011), size: 1.15, color: bases[(k * 7 + (t < 0.5 ? 0 : 2)) % 4], light: 1 };
  });
}

const CPK = { C: ["#cfd3d6", 0.36], N: ["#6fb4e6", 0.37], O: ["#ff5f47", 0.38], H: ["#fff4df", 0.23] }, MOL = 0.3;
function caffeine() {
  const balls = ATOMS.map(([e, ...at]) => ({ at, r: CPK[e][1], color: hex(CPK[e][0]) })), areas = balls.map((b) => b.r ** 2), total = areas.reduce((a, b) => a + b);
  return cloud((rand) => {
    if (rand() < 0.74) {
      let u = rand() * total, k = 0;
      while ((u -= areas[k]) > 0 && k < balls.length - 1) k++;
      const { at, r, color } = balls[k], n = onBall(rand);
      return { at: at.map((v, i) => (v + n[i] * r) * MOL), size: 0.85, color, light: 0.3 + 0.85 * clamp(n[1] * 0.55 + n[2] * 0.35 + 0.45) };
    }
    const [i, j, order] = BONDS[Math.floor(rand() * BONDS.length)], [a, b] = [balls[i - 1], balls[j - 1]], t = rand(), n = onBall(rand);
    const d = b.at.map((v, c) => v - a.at[c]), len = Math.hypot(...d), side = [-d[1] / len, d[0] / len, 0], off = order === 2 ? (rand() < 0.5 ? 0.11 : -0.11) : 0;
    return { at: a.at.map((v, c) => (v + d[c] * t + side[c] * off + n[c] * 0.05) * MOL), size: 0.72, color: blend(a.color, b.color, t < 0.5 ? 0 : 1), light: 0.55 };
  });
}

const RIPPLE = 15;
const sinc = (x, z) => { const r = Math.hypot(x, z) * RIPPLE; return r < 1e-4 ? 1 : Math.sin(r) / r; };
function ripple() {
  const heat = [hex("#1d5d6b"), hex("#3f95a0"), hex("#a9cfc4"), hex("#f6dca8"), hex("#ff9a58"), hex("#ff6a3c")];
  return cloud((rand) => {
    let [x, z] = [rand() * 2 - 1, rand() * 2 - 1];
    const line = rand();
    if (line < 0.42) x = Math.round(x * 22) / 22; else if (line < 0.84) z = Math.round(z * 22) / 22;
    const h = sinc(x, z);
    return { at: [x * 1.25, h * 0.78 - 0.12, z * 1.25], size: line < 0.84 ? 0.82 : 0.6, color: ramp(heat, (h + 0.22) / 1.0), light: line < 0.84 ? 0.95 : 0.4 };
  });
}

/** Points from anything drawn on a canvas. `paint` draws in white; the red channel can say which beat a part belongs to. */
function fromPicture(w, h, paint) {
  const c = Object.assign(document.createElement("canvas"), { width: w, height: h }), x = c.getContext("2d", { willReadFrequently: true });
  paint(x);
  const d = x.getImageData(0, 0, w, h).data, spots = [];
  for (let i = 0; i < w * h; i++) if (d[i * 4 + 3] > 110) spots.push(i);
  return { spots, data: d, pick: (rand) => { const i = spots[Math.floor(rand() * spots.length)]; return { x: (i % w) + rand(), y: Math.floor(i / w) + rand(), r: d[i * 4], g: d[i * 4 + 1], b: d[i * 4 + 2] }; } };
}

// Twinkle, twinkle, little star: steps above middle C, length in beats, word.
const TUNE = [[0, 1, "Twin-"], [0, 1, "kle,"], [4, 1, "twin-"], [4, 1, "kle,"], [5, 1, "lit-"], [5, 1, "tle"], [4, 2, "star"]];
const STAFF = { w: 1500, h: 520, gap: 44, top: 150, left: 40, first: 350, step: 162 };
const noteAt = (k) => { const { gap, top, first, step } = STAFF; return [first + k * step, top + 5 * gap - (TUNE[k][0] * gap) / 2]; };
function music() {
  const { w, h, gap, top, left } = STAFF, warm = hex("#ffb37a"), pale = hex("#f4efe4");
  const pic = fromPicture(w, h, (x) => {
    const tint = (g) => `rgb(${g},0,0)`;
    x.lineWidth = 3; x.strokeStyle = tint(0);
    for (let i = 0; i < 5; i++) { x.beginPath(); x.moveTo(left, top + i * gap); x.lineTo(w - 40, top + i * gap); x.stroke(); }
    x.save(); x.translate(left + 60, top + 3 * gap); x.scale(gap / 7.75, gap / 7.75); x.fillStyle = tint(0); x.fill(new Path2D(CLEF)); x.restore();
    TUNE.forEach(([step, beats], k) => {
      const [nx, ny] = noteAt(k), c = tint(20 + k * 30);
      x.fillStyle = x.strokeStyle = c;
      if (step === 0) { x.fillRect(nx - 44, ny - 2, 88, 4); }
      x.save(); x.translate(nx, ny); x.rotate(-0.36); x.beginPath(); x.ellipse(0, 0, 29, 20, 0, 0, 7);
      if (beats === 2) { x.lineWidth = 9; x.stroke(); } else x.fill();
      x.restore();
      x.fillRect(nx + 22, ny - 150, 6, 146);
    });
    x.fillStyle = tint(0); x.fillRect(STAFF.first + 3.5 * STAFF.step - 3, top, 5, gap * 4); x.fillRect(w - 44, top, 5, gap * 4);
  });
  return cloud((rand) => {
    const p = pic.pick(rand), note = p.r > 10, [x, y] = onStaff(p.x, p.y);
    return { at: [x, y, staffBend(x) + (rand() - 0.5) * 0.02], size: note ? 0.95 : 0.72, color: note ? warm : pale, light: note ? 0.5 : 0.6, beat: note ? 1 - (Math.round((p.r - 20) / 30) + 0.5) / 8 : 0 };
  });
}
const onStaff = (x, y) => [(x - STAFF.w / 2) / 500, (STAFF.h / 2 - y) / 500];
const staffBend = (x) => Math.sin(x * 2.1 + 0.4) * 0.22;

function voice() {
  const you = [hex("#ff5a2e"), hex("#ffb070")], it = [hex("#bfe0e2"), hex("#fff6e6")];
  return cloud((rand, i) => {
    const mine = i % 2, s = Math.floor(rand() * 30) / 29;
    return { at: [rand() * 2 - 1, s, mine], size: 0.8, color: ramp(mine ? you : it, s), light: 0.8 };
  });
}

// Your chat as the star in the middle, and an app on each orbit: distance, angle, size, colours.
const ORBIT = [[1.5, 152, 0.17, "#8fd0c8", "#e9f4ea"], [0.92, 215, 0.12, "#f3d9a4", "#fff0cf"], [1.5, 285, 0.15, "#9fc3dc", "#e8f1f4"], [0.92, 330, 0.13, "#d9a679", "#ffe3bd"], [1.5, 24, 0.16, "#b7c9a4", "#f1f2d8"], [1.5, 80, 0.21, "#ff6a35", "#ffc08a"]]
  .map(([r, a, size, dark, pale]) => ({ at: [Math.cos((a * Math.PI) / 180) * r, 0, Math.sin((a * Math.PI) / 180) * r], r, size, dark: hex(dark), pale: hex(pale) }));
const link = (k, t) => ORBIT[k].at.map((v, i) => v * t + (i === 1 ? Math.sin(Math.PI * t) * 0.16 : 0));
function apps() {
  const total = ORBIT.reduce((a, o) => a + o.size ** 2, 0), white = hex("#fff6e4"), warm = hex("#ffb27a"), thread = hex("#cfe0dc");
  return cloud((rand) => {
    const u = rand();
    if (u < 0.13) {
      const a = rand() * Math.PI * 2, r = 0.34 * Math.sqrt(rand()), p = (v) => Math.sign(v) * Math.abs(v) ** 3;
      return { at: [p(Math.cos(a)) * r, p(Math.sin(a)) * r, (rand() - 0.5) * 0.05], size: 1.1, color: blend(white, warm, r * 2.2), light: 1 };
    }
    if (u < 0.6) {
      let w = rand() * total, k = 0;
      while ((w -= ORBIT[k].size ** 2) > 0 && k < ORBIT.length - 1) k++;
      const o = ORBIT[k], n = onBall(rand), toStar = -(n[0] * o.at[0] + n[2] * o.at[2]) / o.r, band = 0.5 + 0.5 * Math.sin(n[1] * 9 + k * 2 + Math.sin(n[0] * 3));
      return { at: o.at.map((v, i) => v + n[i] * o.size), size: 0.85, color: blend(o.dark, o.pale, band), light: 0.2 + 0.85 * clamp(toStar * 0.75 + n[1] * 0.4 + 0.15) };
    }
    if (u < 0.82) {
      const k = Math.floor(rand() * ORBIT.length), t = rand(), j = onBall(rand), at = link(k, 0.16 + t * (0.84 - ORBIT[k].size / ORBIT[k].r));
      return { at: at.map((v, i) => v + j[i] * 0.006), size: 0.75, color: k === 5 ? warm : thread, light: 0.4, beat: clamp(0.02 + t * 0.97) };
    }
    const r = rand() < 0.38 ? 0.92 : 1.5, a = rand() * Math.PI * 2, j = (rand() - 0.5) * 0.012;
    return { at: [Math.cos(a) * (r + j), j * 0.5, Math.sin(a) * (r + j)], size: 0.62, color: thread, light: 0.42 };
  }, 23);
}

/** Words or a drawing where they are on the page. Points carry a minus sign: they are already in place. */
function inPlace({ W, H, aspect }, pic, rect, scale, paintPoint, every = 1) {
  return cloud((rand, i) => {
    if (!pic.spots.length || i % every) return { at: [0, 0, 0], color: [255, 255, 255] };
    const p = pic.pick(rand), look = paintPoint(p, rand), x = rect.x + p.x / scale, y = rect.y + p.y / scale;
    return { ...look, at: [((x / W) * 2 - 1) * aspect, 1 - (y / H) * 2, 0], size: -look.size };
  }, 11);
}
