export type XY = [x: number, y: number];
export interface Frame { x0: number; x1: number; y0: number; y1: number }
type Reach = [low: number, high: number];

const quarter = Math.PI / 2;
const near = (a: number, b: number) => Math.abs(a - b) < 1e-3;
const whole = (n: number) => near(n, Math.round(n));

/** A step of 1, 2 or 5 tens, hundreds or tenths. */
export function niceStep(span: number, most: number): number {
  const size = 10 ** Math.floor(Math.log10(span / most));
  return [1, 2, 5, 10].find((t) => t * size * most >= span * 0.999)! * size;
}
const inPi = (n: number): string => {   // n counts quarter turns
  const [top, under] = n % 2 ? [n, 2] : [n / 2, 1];
  const times = Math.abs(top) === 1 ? (top < 0 ? "−" : "") : String(top).replace("-", "−");
  return n === 0 ? "0" : `${times}π${under > 1 ? "/2" : ""}`;
};
export const plainNumber = (n: number, step?: number) => {
  if (!Number.isFinite(n)) return "";
  if (step && step > 0 && Math.abs(n) < step * 1e-6) n = 0;
  const sig = step && step > 0 ? Math.min(12, Math.max(6, Math.ceil(Math.log10(Math.max(Math.abs(n), step) / step)) + 2)) : 6;
  const clean = Object.is(n, -0) ? 0 : Number(n.toPrecision(sig));
  return String(clean).replace(/-/g, "−");
};

/** Marks along an axis, in parts of π when its ends are. */
export function marksAlong(low: number, high: number, most: number): { at: number; text: string }[] {
  const turns = [low / quarter, high / quarter];
  const round = turns.every(whole) && high - low > 3 && !(whole(low) && whole(high));
  const step = round ? Math.max(1, Math.ceil((turns[1] - turns[0]) / most)) : niceStep(high - low, most);
  const unit = round ? step * quarter : step;
  const first = Math.ceil(low / unit - 1e-6);
  return Array.from({ length: most * 2 + 2 }, (_, n) => first + n).filter((i) => i * unit <= high + unit * 1e-6).map((i) => ({ at: i * unit, text: round ? inPi(i * step) : plainNumber(i * unit, unit) }));
}

const SPLITS = 14;
const ADAPT = 4;
/** Whether the curve jumps between two points, as tan(x) does. Halving again and again keeps the jump when there is one. */
function jumps(f: (x: number) => number, [x0, y0]: XY, [x1, y1]: XY): boolean {
  const first = Math.abs(y1 - y0);
  if (!first) return false;
  const peak = Math.max(Math.abs(y0), Math.abs(y1));
  for (let i = 0; i < SPLITS; i++) {
    const x = (x0 + x1) / 2;
    const y = f(x);
    if (!Number.isFinite(y)) return true;
    const goLeft = Math.abs(y - y0) > Math.abs(y1 - y);
    if (goLeft) {
      const q3 = f((x + x1) / 2);
      if (!Number.isFinite(q3)) return true;
      if (Math.abs(q3 - y) > Math.abs(y - y0)) { [x0, y0] = [x, y]; continue; }
      [x1, y1] = [x, y];
    } else {
      const q1 = f((x0 + x) / 2);
      if (!Number.isFinite(q1)) return true;
      if (Math.abs(y - q1) > Math.abs(y1 - y)) { [x1, y1] = [x, y]; continue; }
      [x0, y0] = [x, y];
    }
  }
  return Math.abs(y1 - y0) > first * 0.2 || Math.max(Math.abs(y0), Math.abs(y1)) > Math.max(1, peak) * 4;
}
function jumps2D(at: (t: number) => XY, t0: number, p0: XY, t1: number, p1: XY): boolean {
  const dist = (a: XY, b: XY) => Math.hypot(b[0] - a[0], b[1] - a[1]);
  const first = dist(p0, p1);
  if (!first) return false;
  for (let i = 0; i < SPLITS; i++) {
    const t = (t0 + t1) / 2;
    const p = at(t);
    if (p.some((v) => !Number.isFinite(v))) return true;
    if (dist(p, p0) > dist(p1, p)) [t1, p1] = [t, p]; else [t0, p0] = [t, p];
  }
  return dist(p0, p1) > first * 0.2;
}

/** The curve y = f(x) as unbroken pieces. `tall` is how much height is in view. */
export function tracePieces(f: (x: number) => number, low: number, high: number, steps: number, tall: number): XY[][] {
  const pieces: XY[][] = [];
  let piece: XY[] = [];
  const end = () => { if (piece.length > 1) pieces.push(piece); piece = []; };
  const refine = (x0: number, y0: number, x1: number, y1: number, depth: number) => {
    const xm = (x0 + x1) / 2;
    const ym = f(xm);
    if (!Number.isFinite(ym)) { end(); piece.push([x1, y1]); return; }
    const [d01, d0m, dm1] = [Math.abs(y1 - y0), Math.abs(ym - y0), Math.abs(y1 - ym)];
    const jump = d01 > tall * 0.15 || d0m > tall * 0.15 || dm1 > tall * 0.15;
    const far = Math.min(Math.abs(y0), Math.abs(y1), Math.abs(ym)) > tall * 200 && Math.sign(y0) === Math.sign(y1) && Math.sign(ym) === Math.sign(y0) && !jump;
    if (depth < ADAPT && !far && (Math.abs(ym - (y0 + y1) / 2) > tall * 0.0025 || jump)) {
      refine(x0, y0, xm, ym, depth + 1);
      refine(xm, ym, x1, y1, depth + 1);
      return;
    }
    const split = (d01 > tall * 0.15 && jumps(f, [x0, y0], [x1, y1]))
      || (d0m > tall * 0.15 && jumps(f, [x0, y0], [xm, ym]))
      || (dm1 > tall * 0.15 && jumps(f, [xm, ym], [x1, y1]))
      || (Math.max(Math.abs(y0), Math.abs(y1), Math.abs(ym)) > tall * 10 && (() => {
        const [q1, q3] = [f((x0 + xm) / 2), f((xm + x1) / 2)];
        return !Number.isFinite(q1) || !Number.isFinite(q3)
          || (Math.abs(q1 - y0) > tall * 0.15 && jumps(f, [x0, y0], [(x0 + xm) / 2, q1]))
          || (Math.abs(q3 - ym) > tall * 0.15 && jumps(f, [xm, ym], [(xm + x1) / 2, q3]));
      })());
    if (split) end();
    piece.push([x1, y1]);
  };
  let prev: XY | null = null;
  for (let i = 0; i <= steps; i++) {
    const x = low + ((high - low) * i) / steps;
    const y = f(x);
    if (!Number.isFinite(y)) { end(); prev = null; continue; }
    if (!prev) piece.push([x, y]);
    else refine(prev[0], prev[1], x, y, 0);
    prev = [x, y];
  }
  end();
  return pieces;
}
/** A curve given by where it is at each moment. */
export function tracePath(at: (t: number) => XY, low: number, high: number, steps: number, span = 10): XY[][] {
  const dist = (a: XY, b: XY) => Math.hypot(b[0] - a[0], b[1] - a[1]);
  const pieces: XY[][] = [];
  let piece: XY[] = [];
  const end = () => { if (piece.length > 1) pieces.push(piece); piece = []; };
  const refine = (t0: number, p0: XY, t1: number, p1: XY, depth: number) => {
    const tm = (t0 + t1) / 2;
    const pm = at(tm);
    if (pm.some((v) => !Number.isFinite(v))) { end(); piece.push(p1); return; }
    const [d01, d0m, dm1] = [dist(p0, p1), dist(p0, pm), dist(pm, p1)];
    const jump = d01 > span * 0.15 || d0m > span * 0.15 || dm1 > span * 0.15;
    const far = Math.min(Math.hypot(p0[0], p0[1]), Math.hypot(p1[0], p1[1]), Math.hypot(pm[0], pm[1])) > span * 200 && !jump;
    const dev = Math.hypot(pm[0] - (p0[0] + p1[0]) / 2, pm[1] - (p0[1] + p1[1]) / 2);
    if (depth < ADAPT && !far && (dev > span * 0.0025 || jump)) {
      refine(t0, p0, tm, pm, depth + 1);
      refine(tm, pm, t1, p1, depth + 1);
      return;
    }
    const split = (d01 > span * 0.15 && jumps2D(at, t0, p0, t1, p1))
      || (d0m > span * 0.15 && jumps2D(at, t0, p0, tm, pm))
      || (dm1 > span * 0.15 && jumps2D(at, tm, pm, t1, p1));
    if (split) end();
    piece.push(p1);
  };
  let prev: { t: number; p: XY } | null = null;
  for (let i = 0; i <= steps; i++) {
    const t = low + ((high - low) * i) / steps;
    const p = at(t);
    if (p.some((v) => !Number.isFinite(v))) { end(); prev = null; continue; }
    if (!prev) piece.push(p);
    else refine(prev.t, prev.p, t, p, 0);
    prev = { t, p };
  }
  end();
  return pieces;
}

/** How high and low to show. The few values that shoot off to infinity don't count. */
export function reachOf(values: number[]): Reach {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!sorted.length) return [-1, 1];
  const at = (share: number) => sorted[Math.round(share * (sorted.length - 1))];
  const [low, high, inner] = [sorted[0], sorted.at(-1)!, at(0.9) - at(0.1)];
  let [a, b] = high - low > inner * 8 && inner > 0 ? [at(0.5) - inner * 1.2, at(0.5) + inner * 1.2] : [low, high];
  [a, b] = [Math.max(a, low), Math.min(b, high)];
  const flat = Math.max(1, Math.abs(a) * 0.1);
  if (b - a < flat * 1e-9) return [a - flat, b + flat];
  if (a > 0 && a < (b - a) * 0.6) a = 0;
  if (b < 0 && -b < (b - a) * 0.6) b = 0;
  const room = (b - a) * 0.08;
  return [a - room, b + room];
}

/** The same middle with one unit as long sideways as upwards, so circles stay round. */
export function squared(f: Frame, width: number, height: number): Frame {
  const unit = Math.max((f.x1 - f.x0) / width, (f.y1 - f.y0) / height);
  const [cx, cy] = [(f.x0 + f.x1) / 2, (f.y0 + f.y1) / 2];
  return { x0: cx - (unit * width) / 2, x1: cx + (unit * width) / 2, y0: cy - (unit * height) / 2, y1: cy + (unit * height) / 2 };
}
/** Beyond this, neighbouring numbers on an axis are the same number to a computer. */
const distinct = (a: number, b: number) => b - a > 1e-9 * Math.max(Math.abs(a), Math.abs(b), 1e-3) && b - a < 1e15;
export const drawable = (f: Frame) => distinct(f.x0, f.x1) && distinct(f.y0, f.y1);
/** Nearer when `by` is below one, around a point that is given as its share of the width and the height. */
export const zoomAt = (f: Frame, by: number, rx = 0.5, ry = 0.5): Frame => {
  const [w, h] = [(f.x1 - f.x0) * by, (f.y1 - f.y0) * by];
  const [wx, wy] = [f.x0 + rx * (f.x1 - f.x0), f.y0 + ry * (f.y1 - f.y0)];
  const to = { x0: wx - rx * w, x1: wx + (1 - rx) * w, y0: wy - ry * h, y1: wy + (1 - ry) * h };
  return drawable(to) ? to : f;
};
const GAUSS = 0.5 / Math.sqrt(3);
const isPole = (f: (x: number) => number, x0: number, y0: number, x1: number, y1: number, floor: number): boolean => {
  const peak0 = Math.max(Math.abs(y0), Math.abs(y1));
  for (let i = 0; i < SPLITS; i++) {
    const xm = (x0 + x1) / 2;
    const ym = f(xm);
    if (!Number.isFinite(ym)) return true;
    if (Math.abs(ym - y0) > Math.abs(y1 - ym)) [x1, y1] = [xm, ym]; else [x0, y0] = [xm, ym];
  }
  const peak1 = Math.max(Math.abs(y0), Math.abs(y1));
  return peak1 > floor * 50 && peak1 > peak0 * 4;
};

/** The area between a curve and the x axis. What lies below counts as negative. */
export function areaUnder(f: (x: number) => number, from: number, to: number): number {
  if (!Number.isFinite(from) || !Number.isFinite(to)) return NaN;
  if (from === to) return 0;
  if (from > to) return -areaUnder(f, to, from);
  const span = to - from;
  const quad = (n: number): { sum: number; samples: XY[] } => {
    let sum = 0;
    const samples: XY[] = [];
    for (let i = 0; i < n; i++) {
      for (const s of [-GAUSS, GAUSS]) {
        const t = (i + 0.5 + s) / n;
        const x = from + span * (3 * t * t - 2 * t * t * t);
        const y = f(x);
        if (!Number.isFinite(y)) return { sum: NaN, samples };
        sum += y * 6 * t * (1 - t);
        samples.push([x, y]);
      }
    }
    return { sum: (sum * span) / (2 * n), samples };
  };
  const a = quad(120);
  if (!Number.isFinite(a.sum)) return NaN;
  const b = quad(240);
  if (!Number.isFinite(b.sum)) return NaN;
  const abs = b.samples.map(([, y]) => Math.abs(y)).sort((u, v) => u - v);
  const scale = Math.max(1, abs[Math.floor(abs.length / 2)] ?? 1);
  if (Math.abs(b.sum - a.sum) > 0.05 * Math.max(1, Math.abs(b.sum)) && abs.at(-1)! > scale * 50) return NaN;
  for (let i = 1; i < b.samples.length; i++) {
    const [[x0, y0], [x1, y1]] = [b.samples[i - 1], b.samples[i]];
    if (Math.max(Math.abs(y0), Math.abs(y1)) > scale * 50) {
      const ym = f((x0 + x1) / 2);
      if (!Number.isFinite(ym) || Math.abs(ym) > Math.max(Math.abs(y0), Math.abs(y1)) * 2) return NaN;
    }
    if (Math.abs(y1 - y0) > scale * 4 && isPole(f, x0, y0, x1, y1, scale)) return NaN;
  }
  return b.sum;
}

export function slopeAt(f: (x: number) => number, x: number): number {
  const y0 = f(x);
  if (!Number.isFinite(y0)) return NaN;
  const h = 1e-5 * Math.max(1, Math.abs(x));
  const h2 = h / 4;
  const [yp, ym] = [f(x + h), f(x - h)];
  if (Number.isFinite(yp) && Number.isFinite(ym)) {
    const [yp2, ym2] = [f(x + h2), f(x - h2)];
    if (!Number.isFinite(yp2) || !Number.isFinite(ym2)) return NaN;
    const [sl, sr, sl2, sr2] = [(y0 - ym) / h, (yp - y0) / h, (y0 - ym2) / h2, (yp2 - y0) / h2];
    const scale = Math.max(1, Math.abs(sl2), Math.abs(sr2));
    const corner = Math.abs(sl2 - sr2) > 1e-2 * scale && Math.abs(sl2 - sr2) > 0.5 * Math.abs(sl - sr);   // where it only bends, the two sides draw together as h shrinks
    const upright = Math.abs(sl2) > 1.2 * Math.abs(sl) && Math.abs(sr2) > 1.2 * Math.abs(sr) && Math.abs(sl2 - sl) > 0.1 * scale;
    if (corner || upright) return NaN;
    return (yp - ym) / (2 * h);
  }
  if (!Number.isFinite(yp) && !Number.isFinite(ym)) return NaN;
  const dir = Number.isFinite(yp) ? 1 : -1;
  const [y1, y2] = [dir > 0 ? yp : ym, f(x + dir * h2)];
  if (!Number.isFinite(y2)) return NaN;
  const [s1, s2] = [(y1 - y0) / (dir * h), (y2 - y0) / (dir * h2)];
  if (Math.abs(s2 - s1) > 0.05 * Math.max(1, Math.abs(s2))) return NaN;
  const y3 = f(x + 2 * dir * h);
  return Number.isFinite(y3) ? (-3 * y0 + 4 * y1 - y3) / (2 * dir * h) : s2;
}
