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
export const plainNumber = (n: number) => String(Number(n.toPrecision(6))).replace("-", "−");

/** Marks along an axis, in parts of π when its ends are. */
export function marksAlong(low: number, high: number, most: number): { at: number; text: string }[] {
  const turns = [low / quarter, high / quarter];
  const round = turns.every(whole) && high - low > 3 && !(whole(low) && whole(high));
  const step = round ? Math.max(1, Math.ceil((turns[1] - turns[0]) / most)) : niceStep(high - low, most);
  const unit = round ? step * quarter : step;
  const first = Math.ceil(low / unit - 1e-6);
  return Array.from({ length: most * 2 + 2 }, (_, n) => first + n).filter((i) => i * unit <= high + unit * 1e-6).map((i) => ({ at: i * unit, text: round ? inPi(i * step) : plainNumber(i * unit) }));
}

const SPLITS = 14;
/** Whether the curve jumps between two points, as tan(x) does. Halving again and again keeps the jump when there is one. */
function jumps(f: (x: number) => number, [x0, y0]: XY, [x1, y1]: XY): boolean {
  const first = Math.abs(y1 - y0);
  for (let i = 0; i < SPLITS; i++) {
    const x = (x0 + x1) / 2;
    const y = f(x);
    if (Number.isNaN(y)) return true;
    if (Math.abs(y - y0) > Math.abs(y1 - y)) [x1, y1] = [x, y]; else [x0, y0] = [x, y];
  }
  return Math.abs(y1 - y0) > first * 0.2;
}

/** The curve y = f(x) as unbroken pieces. `tall` is how much height is in view. */
export function tracePieces(f: (x: number) => number, low: number, high: number, steps: number, tall: number): XY[][] {
  const pieces: XY[][] = [];
  let piece: XY[] = [];
  const end = () => { if (piece.length > 1) pieces.push(piece); piece = []; };
  for (let i = 0; i <= steps; i++) {
    const x = low + ((high - low) * i) / steps;
    const at: XY = [x, f(x)];
    if (Number.isNaN(at[1])) { end(); continue; }
    const last = piece.at(-1);
    if (last && Math.abs(at[1] - last[1]) > tall * 0.15 && jumps(f, last, at)) end();
    piece.push(at);
  }
  end();
  return pieces;
}
/** A curve given by where it is at each moment. */
export function tracePath(at: (t: number) => XY, low: number, high: number, steps: number): XY[][] {
  const pieces: XY[][] = [[]];
  for (let i = 0; i <= steps; i++) {
    const p = at(low + ((high - low) * i) / steps);
    if (p.some(Number.isNaN)) { if (pieces.at(-1)!.length) pieces.push([]); } else pieces.at(-1)!.push(p);
  }
  return pieces.filter((p) => p.length > 1);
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
export const zoomed = (f: Frame, by: number): Frame => {
  const [cx, cy, w, h] = [(f.x0 + f.x1) / 2, (f.y0 + f.y1) / 2, ((f.x1 - f.x0) / 2) * by, ((f.y1 - f.y0) / 2) * by];
  const to = { x0: cx - w, x1: cx + w, y0: cy - h, y1: cy + h };
  return drawable(to) ? to : f;
};

const STEPS = 400;
/** The area between a curve and the x axis. What lies below counts as negative. */
export function areaUnder(f: (x: number) => number, from: number, to: number): number {
  const h = (to - from) / STEPS;
  let sum = f(from) + f(to);
  for (let i = 1; i < STEPS; i++) sum += f(from + i * h) * (i % 2 ? 4 : 2);
  return (sum * h) / 3;
}
export const slopeAt = (f: (x: number) => number, x: number) => { const h = 1e-5 * Math.max(1, Math.abs(x)); return (f(x + h) - f(x - h)) / (2 * h); };
