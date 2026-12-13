import type { GeoShape, Geometry } from "../visual-spec.gen.ts";
import type { XY } from "./plane-math.ts";

export type Spots = Map<string, XY>;
const minus = (a: XY, b: XY): XY => [a[0] - b[0], a[1] - b[1]];
const plus = (a: XY, b: XY, times = 1): XY => [a[0] + b[0] * times, a[1] + b[1] * times];
const dot = (a: XY, b: XY) => a[0] * b[0] + a[1] * b[1];
const cross = (a: XY, b: XY) => a[0] * b[1] - a[1] * b[0];
export const far = (a: XY, b: XY) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const left = ([x, y]: XY): XY => [-y, x];

const meet = (a: XY, b: XY, c: XY, d: XY): XY => {
  const [u, v] = [minus(b, a), minus(d, c)];
  return plus(a, u, cross(minus(c, a), v) / cross(u, v));
};
const foot = (p: XY, a: XY, b: XY): XY => { const u = minus(b, a); return plus(a, u, dot(minus(p, a), u) / dot(u, u)); };
const mean = (...ps: XY[]): XY => [ps.reduce((n, p) => n + p[0], 0) / ps.length, ps.reduce((n, p) => n + p[1], 0) / ps.length];

type Rule = Geometry["points"][number]["rule"];
/** How many points each rule works from, and where that puts the new one. `at` is where it was drawn or dragged to. */
const RULES: Record<Exclude<Rule, "free" | "fixed">, [number, (at: XY, ...of: XY[]) => XY]> = {
  on_circle: [2, (at, o, p) => { const d = far(at, o) || 1; return plus(o, minus(at, o), far(o, p) / d); }],
  midpoint: [2, (_, a, b) => mean(a, b)],
  foot: [3, (_, p, a, b) => foot(p, a, b)],
  meet: [4, (_, a, b, c, d) => meet(a, b, c, d)],
  centroid: [3, (_, a, b, c) => mean(a, b, c)],
  circumcenter: [3, (_, a, b, c) => { const [m, n] = [mean(a, b), mean(b, c)]; return meet(m, plus(m, left(minus(b, a))), n, plus(n, left(minus(c, b)))); }],
  incenter: [3, (_, a, b, c) => { const [x, y, z] = [far(b, c), far(a, c), far(a, b)]; const s = x + y + z; return [(a[0] * x + b[0] * y + c[0] * z) / s, (a[1] * x + b[1] * y + c[1] * z) / s]; }],
  orthocenter: [3, (_, a, b, c) => meet(a, foot(a, b, c), b, foot(b, a, c))],
  square_corner: [2, (_, a, b) => plus(a, left(minus(b, a)))],
  parallelogram: [3, (_, a, b, d) => plus(b, minus(d, a))],
};
export const canDrag = (rule: Rule) => rule === "free" || rule === "on_circle";

/** Where every point is, with the ones the user dragged. A point whose rule can't be followed stays where it was drawn, and `lost` says so. */
export function solve(spec: Geometry, dragged: Spots): { spots: Spots; lost: string[] } {
  const spots: Spots = new Map();
  const lost: string[] = [];
  for (const p of spec.points) {
    const at: XY = dragged.get(p.name) ?? [p.x, p.y];
    if (p.rule === "free" || p.rule === "fixed") { spots.set(p.name, at); continue; }
    const [count, put] = RULES[p.rule];
    const of = p.of.slice(0, count).map((n) => spots.get(n));
    if (of.length < count || of.some((x) => !x)) { lost.push(p.name); spots.set(p.name, [p.x, p.y]); continue; }
    const to = put(at, ...(of as XY[]));
    if (to.every(Number.isFinite)) spots.set(p.name, to);   // two parallel lines never meet: the point is gone until they do
  }
  return { spots, lost };
}

export const angleAt = (a: XY, b: XY, c: XY) => (Math.abs(Math.atan2(cross(minus(a, b), minus(c, b)), dot(minus(a, b), minus(c, b)))) * 180) / Math.PI;
export const areaOf = (ps: XY[]) => Math.abs(ps.reduce((n, p, i) => n + cross(p, ps[(i + 1) % ps.length]), 0)) / 2;

const short = (n: number, places: number) => String(Number(n.toFixed(places)));
export function measureOf(kind: GeoShape["kind"], ps: XY[]): string {
  if (kind === "angle") return `${short(angleAt(ps[0], ps[1], ps[2]), 1)}°`;
  return kind === "polygon" ? short(areaOf(ps), 2) : kind === "line" || kind === "ray" ? "" : short(far(ps[0], ps[1]), 2);
}
export const NEEDS: Record<GeoShape["kind"], number> = { segment: 2, line: 2, ray: 2, arrow: 2, circle: 2, polygon: 3, angle: 3 };
