import land from "./land.json" with { type: "json" };

/** The moving picture on the start page: one set of pills that keeps rearranging into what the app can draw.
    x runs from the middle, y upwards from the top of the text box. */
export const WIDE = 460, HIGH = 300;
const UNDER = 24;          // how far it goes on behind the text box

export type Paper = HTMLCanvasElement | OffscreenCanvas;
type Rgb = [number, number, number];
export interface Ink { sea: string; land: string; soft: string; sun: string; ink: string; page: string }
export type Note =
  | { kind: "paper"; paper: Paper }
  | { kind: "size"; width: number; ratio: number }
  | { kind: "ink"; ink: Ink }
  | { kind: "show"; figure: number }
  | { kind: "run"; on: boolean; still: boolean };

interface Pill { x: number; y: number; long: number; thick: number; turn: number; color: Rgb }
type Inks = Record<keyof Ink, Rgb>;

const { sin, cos, PI, min, max, floor } = Math;
const pill = (x: number, y: number, long: number, thick: number, color: Rgb, turn = 0): Pill => ({ x, y, long, thick, turn, color });
const dot = (x: number, y: number, size: number, color: Rgb) => pill(x, y, size, size, color);
const line = (x: number, y: number, u: number, v: number, thick: number, color: Rgb) => pill((x + u) / 2, (y + v) / 2, Math.hypot(u - x, v - y) + thick, thick, color, Math.atan2(v - y, u - x));
const smooth = (t: number) => { const p = min(1, max(0, t)); return p * p * (3 - 2 * p); };
const rad = PI / 180;

const R = 150, SEA_AT = 112;
const [DELHI, TOKYO] = [[77.2, 28.6], [139.7, 35.7]].map(([lon, lat]) => [cos(lat! * rad) * cos(lon! * rad), cos(lat! * rad) * sin(lon! * rad), sin(lat! * rad)] as const) as [readonly [number, number, number], readonly [number, number, number]];
const APART = Math.acos(DELHI[0] * TOKYO[0] + DELHI[1] * TOKYO[1] + DELHI[2] * TOKYO[2]);
const LEGS = 22;

function globe(t: number, ink: Inks): Pill[] {
  const facing = 108 - 40 * cos(t * 0.3);
  const out = [dot(0, SEA_AT, R * 2 + 12, ink.sea)];
  for (const { up, runs } of land) {
    const half = R * Math.sqrt(1 - up * up);
    for (const [a, b] of runs as [number, number][]) {
      const from = ((a - facing + 540) % 360) - 180;
      const [l, r] = [max(-90, from), min(90, from + b - a)];
      const [x, u] = l < r ? [half * sin(l * rad), half * sin(r * rad)] : [half * (from > 0 ? 1 : -1), half * (from > 0 ? 1 : -1)];
      out.push(pill((x + u) / 2, SEA_AT + R * up, u - x, min(9.5, u - x), ink.land));
    }
  }
  const on = (s: number): [number, number] => {
    const [p, q] = [sin((1 - s) * APART) / sin(APART), sin(s * APART) / sin(APART)];
    const [x, y, z] = [0, 1, 2].map((i) => DELHI[i]! * p + TOKYO[i]! * q) as [number, number, number];
    const high = R * (1 + 0.24 * sin(PI * s));
    const lon = Math.atan2(y, x) - facing * rad;
    return [high * Math.hypot(x, y) * sin(lon), SEA_AT + high * z];
  };
  const flown = smooth(((t - 0.9) % 6.5) / 3.6);
  for (let i = 0; i < LEGS; i++) {
    const [p, q] = [on(i / LEGS), on((i + 1) / LEGS)];
    out.push((i + 1) / LEGS <= flown ? line(...p, ...q, 4, ink.sun) : dot((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, 3.4, ink.sun));
  }
  return [...out, dot(...on(0), 13, ink.ink), dot(...on(1), 13, ink.ink), dot(...on(flown), 17, ink.sun)];
}

const SIGNUPS = [120, 180, 240, 310, 390];
function bars(t: number, ink: Inks): Pill[] {
  const out = [pill(0, -10, 400, 4, ink.soft)];
  SIGNUPS.forEach((n, i) => {
    const rows = Math.round(n / 30);
    for (let k = 0; k < rows; k++) {
      const swell = max(0, sin(t * 1.7 - k * 0.32 - i * 0.55)) ** 6;
      out.push(pill((i - 2) * 86, 12 + k * 20.5 + swell * 3, 62 + swell * 8, 14, i === 4 ? ink.sun : ink.soft));
    }
  });
  return out;
}

const YEARS = 12;
function loan(t: number, ink: Inks): Pill[] {
  const [rate, sum] = [0.5 - 0.5 * cos(t * 0.75), 0.5 + 0.5 * sin(t * 0.52 + 0.6)];
  const i = 0.03 + rate * 0.09;
  let owed = 0.68 + sum * 0.32;
  const pays = (owed * i) / (1 - (1 + i) ** -YEARS);
  const out: Pill[] = [];
  [rate, sum].forEach((at, k) => {
    const y = 72 - k * 38, x = -190 + at * 380;
    out.push(line(-190, y, 190, y, 6, ink.soft), line(-190, y, x, y, 6, ink.ink), dot(x, y, 25, ink.sun));
  });
  for (let k = 0; k < YEARS; k++) {
    const x = (k - (YEARS - 1) / 2) * 33, interest = owed * i, scale = 1000;
    const paid = (pays - interest) * scale;
    out.push(pill(x, 106 + paid / 2, max(17, paid), 17, ink.land, PI / 2), pill(x, 110 + paid + (interest * scale) / 2, max(17, interest * scale), 17, ink.sun, PI / 2));
    owed -= pays - interest;
  }
  return out;
}

// Caffeine: a six-sided ring and a five-sided one that share a side, each bond one unit long.
const ATOMS: [number, number, "C" | "N" | "O"][] = [
  [-0.866, 0.5, "N"], [-0.866, -0.5, "C"], [0, -1, "N"], [0.866, -0.5, "C"], [0.866, 0.5, "C"], [0, 1, "C"],
  [1.817, 0.809, "N"], [2.405, 0, "C"], [1.817, -0.809, "N"],
  [0, 2, "O"], [-1.732, -1, "O"], [-1.732, 1, "C"], [0, -2, "C"], [2.126, 1.76, "C"]];
const BONDS: [number, number, 1 | 2][] = [[0, 1, 1], [1, 2, 1], [2, 3, 1], [3, 4, 2], [4, 5, 1], [5, 0, 1], [4, 6, 1], [6, 7, 1], [7, 8, 2], [8, 3, 1], [5, 9, 2], [1, 10, 2], [0, 11, 1], [2, 12, 1], [6, 13, 1]];
function caffeine(t: number, ink: Inks): Pill[] {
  const [yaw, tilt, size] = [0.75 * sin(t * 0.6 - 0.5), 0.1 * sin(t * 0.8), 61];
  const at = ATOMS.map(([x, y]) => {
    const [u, v] = [(x - 0.34) * cos(tilt) - y * sin(tilt), (x - 0.34) * sin(tilt) + y * cos(tilt)];
    const near = 1 + u * sin(yaw) * 0.09;
    return { x: u * cos(yaw) * size * near, y: 150 + v * size * near + 4 * sin(t * 1.1), near };
  });
  return [
    ...BONDS.flatMap(([a, b, n]) => {
      const [p, q] = [at[a]!, at[b]!], long = Math.hypot(q.x - p.x, q.y - p.y) || 1;
      const [dx, dy] = [(-(q.y - p.y) / long) * 5, ((q.x - p.x) / long) * 5];
      return n === 1 ? [line(p.x, p.y, q.x, q.y, 6, ink.soft)] : [line(p.x + dx, p.y + dy, q.x + dx, q.y + dy, 5, ink.soft), line(p.x - dx, p.y - dy, q.x - dx, q.y - dy, 5, ink.soft)];
    }),
    ...at.map((p, i) => dot(p.x, p.y, (ATOMS[i]![2] === "C" ? 32 : 40) * p.near, ink[({ C: "ink", N: "land", O: "sun" } as const)[ATOMS[i]![2]]])),
  ];
}

// Twinkle, twinkle: steps above the lowest line (E), and beats.
const TUNE: [number, number][] = [[-2, 1], [-2, 1], [2, 1], [2, 1], [3, 1], [3, 1], [2, 2]];
const BEAT = 0.62, GAP = 29, LOWEST = 92;
function tune(t: number, ink: Inks): Pill[] {
  const out = [0, 1, 2, 3, 4].map((k) => pill(0, LOWEST + k * GAP, 440, 2.5, ink.soft));
  const now = (t / BEAT) % 9;
  let beat = 0.6;
  TUNE.forEach(([step, beats], i) => {
    const since = (now - beat) / beats;
    const live = since >= 0 && since < 1;
    const x = (i - 3) * 59, y = LOWEST + (step * GAP) / 2 + (live ? 13 * sin(PI * min(1, since * beats)) : 0);
    const color = live ? ink.sun : ink.ink;
    if (step === -2) out.push(pill(x, LOWEST - GAP, 48, 2.5, ink.soft));
    out.push(line(x + 13, y + 4, x + 13, y + 84, 3.5, color), pill(x, y, 33, 23, color, 0.36));
    if (beats === 2) out.push(pill(x, y, 21, 9, ink.page, 0.5));
    beat += beats;
  });
  return out;
}

const FIGURES = [globe, bars, loan, caffeine, tune];
export const COUNT = FIGURES.length;

const MOVES = 0.85, SPREAD = 0.4;        // seconds
const seen = (p: Pill) => p.long > 0.5;
const byPlace = (pills: Pill[]) => pills.map((p, i) => ({ p, i })).filter(({ p, i }) => i && seen(p)).sort((a, b) => a.p.x - b.p.x || a.p.y - b.p.y).map(({ i }) => i);

/** Which pill becomes which: from left to right, so a figure flows into the next. The fewer ones split or join. */
export function pairs(from: Pill[], to: Pill[]): { a: number; b: number; wait: number }[] {
  const [left, right] = [byPlace(from), byPlace(to)], n = max(left.length, right.length);
  const out = Array.from({ length: n }, (_, j) => ({ a: left.length ? left[floor((j * left.length) / n)]! : 0, b: right[floor((j * right.length) / n)]!, wait: (j / n) * SPREAD }));
  return [{ a: 0, b: 0, wait: 0 }, ...out].sort((p, q) => p.b - q.b);
}
export const figure = (n: number, t: number, ink: Inks) => FIGURES[n]!(t, ink);

function between(a: Pill, b: Pill, t: number): Pill {
  if (t >= 1) return b;
  const p = t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2, mix = (x: number, y: number) => x + (y - x) * p;
  const turn = ((b.turn - a.turn + PI * 2.5) % PI) - PI / 2;       // a pill looks the same turned halfway round
  return { x: mix(a.x, b.x), y: mix(a.y, b.y), long: mix(a.long, b.long), thick: mix(a.thick, b.thick), turn: a.turn + turn * p, color: [0, 1, 2].map((i) => mix(a.color[i]!, b.color[i]!)) as Rgb };
}

let paper: Paper | undefined, ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null = null;
let inks: Inks | undefined;
let [width, ratio, shown, since, last, frame] = [0, 1, -1, 0, 0, 0];
let [running, still] = [false, false];
let now: Pill[] = [], moves: ReturnType<typeof pairs> = [], before: Pill[] = [];

function paint(at: number) {
  if (!ctx || !paper || !inks || !width || shown < 0) return;
  const t = still ? 4 : (at - since) / 1000;
  const to = figure(shown, t, inks);
  now = still || t > MOVES + SPREAD ? to.filter(seen) : moves.map(({ a, b, wait }) => between(before[a]!, to[b]!, max(0, (t - wait) / MOVES)));
  const scale = (width / WIDE) * ratio;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, paper.width, paper.height);
  ctx.setTransform(scale, 0, 0, -scale, paper.width / 2, HIGH * scale);
  ctx.lineCap = "round";
  for (const { x, y, long, thick, turn, color } of now) {
    const wide = min(long, thick), half = max(0.01, (long - wide) / 2), [dx, dy] = [cos(turn) * half, sin(turn) * half];
    ctx.strokeStyle = `rgb(${color.map(Math.round).join(" ")})`;
    ctx.lineWidth = wide;
    ctx.beginPath(); ctx.moveTo(x - dx, y - dy); ctx.lineTo(x + dx, y + dy); ctx.stroke();
  }
}
function loop(at: number) {
  frame = requestAnimationFrame(loop);
  if (at - last < 15) return;      // 60 a second is enough on any screen
  last = at;
  paint(at);
}

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb;
export function handle(n: Note) {
  if (n.kind === "paper") { paper = n.paper; ctx = paper.getContext("2d") as typeof ctx; [shown, now] = [-1, []]; }
  else if (n.kind === "size") {
    [width, ratio] = [n.width, n.ratio];
    if (paper) { paper.width = Math.round(width * ratio); paper.height = Math.round(((width * (HIGH + UNDER)) / WIDE) * ratio); }
  } else if (n.kind === "ink") inks = Object.fromEntries(Object.entries(n.ink).map(([k, v]) => [k, rgb(v)])) as Inks;
  else if (n.kind === "run") {
    still = n.still;
    const go = n.on && !still;
    if (go && !running) frame = requestAnimationFrame(loop); else if (!go) cancelAnimationFrame(frame);
    running = go;
  } else if (inks && n.figure !== shown) {
    before = now.length ? now : [pill(0, -8, WIDE * 0.8, 4, inks.soft)];
    [shown, since] = [n.figure, performance.now()];
    moves = pairs(before, figure(shown, 0, inks));
  }
  if (!running) paint(performance.now());
}
