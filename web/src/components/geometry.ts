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
  const denom = cross(u, v);
  const scale = Math.hypot(u[0], u[1]) * Math.hypot(v[0], v[1]);
  if (!scale || Math.abs(denom) <= 1e-9 * scale) return [NaN, NaN];
  return plus(a, u, cross(minus(c, a), v) / denom);
};
const foot = (p: XY, a: XY, b: XY): XY => {
  const u = minus(b, a);
  const d2 = dot(u, u);
  return d2 > 1e-24 ? plus(a, u, dot(minus(p, a), u) / d2) : [NaN, NaN];
};
const mean = (...ps: XY[]): XY => [ps.reduce((n, p) => n + p[0], 0) / ps.length, ps.reduce((n, p) => n + p[1], 0) / ps.length];

type Rule = Geometry["points"][number]["rule"];
/** How many points each rule works from, and where that puts the new one. `at` is where it was drawn or dragged to. */
const RULES: Record<Exclude<Rule, "free" | "fixed">, [number, (at: XY, ...of: XY[]) => XY]> = {
  on_circle: [2, (at, o, p) => { const d = far(at, o); const r = far(o, p); return d > 1e-12 ? plus(o, minus(at, o), r / d) : [o[0] + r, o[1]]; }],
  midpoint: [2, (_, a, b) => mean(a, b)],
  foot: [3, (_, p, a, b) => foot(p, a, b)],
  meet: [4, (_, a, b, c, d) => meet(a, b, c, d)],
  centroid: [3, (_, a, b, c) => mean(a, b, c)],
  circumcenter: [3, (_, a, b, c) => { const [m, n] = [mean(a, b), mean(b, c)]; return meet(m, plus(m, left(minus(b, a))), n, plus(n, left(minus(c, b)))); }],
  incenter: [3, (_, a, b, c) => { const [x, y, z] = [far(b, c), far(a, c), far(a, b)]; const s = x + y + z; return s > 1e-12 ? [(a[0] * x + b[0] * y + c[0] * z) / s, (a[1] * x + b[1] * y + c[1] * z) / s] : [NaN, NaN]; }],
  orthocenter: [3, (_, a, b, c) => meet(a, foot(a, b, c), b, foot(b, a, c))],
  square_corner: [2, (_, a, b) => plus(a, left(minus(b, a)))],
  parallelogram: [3, (_, a, b, d) => plus(b, minus(d, a))],
};
export const canDrag = (rule: Rule) => rule === "free" || rule === "on_circle";

/** Where every point is, with the ones the user dragged. A point whose rule can't be followed stays where it was drawn, and `lost` says so. */
export function solve(spec: Geometry, dragged: Spots): { spots: Spots; lost: string[]; parallel: string[] } {
  const spots: Spots = new Map();
  const lost: string[] = [];
  const parallel: string[] = [];
  const byName = new Map(spec.points.filter((p) => p?.name).map((p) => [p.name, p]));
  const state = new Map<string, 1 | 2>();
  const valid = (xy: XY) => xy.every(Number.isFinite);

  const visit = (name: string): boolean => {
    const st = state.get(name);
    if (st === 2) return true;
    if (st === 1) return false;
    state.set(name, 1);
    const p = byName.get(name)!;
    const base: XY = [p.x, p.y];
    const at: XY = canDrag(p.rule) ? (dragged.get(p.name) ?? base) : base;
    if (p.rule === "free" || p.rule === "fixed") {
      if (valid(at)) spots.set(p.name, at);
      state.set(name, 2);
      return true;
    }
    const entry = RULES[p.rule];
    if (!entry) { state.set(name, 2); return true; }
    const [count, put] = entry;
    const deps = (Array.isArray(p.of) ? p.of : []).slice(0, count);
    if (deps.length < count || deps.some((n) => !byName.has(n))) {
      lost.push(p.name);
      if (valid(base)) spots.set(p.name, base);
      state.set(name, 2);
      return true;
    }
    let cycle = false;
    for (const d of deps) if (!visit(d)) cycle = true;
    const of = deps.map((n) => spots.get(n));
    if (cycle || of.some((x) => !x)) {
      lost.push(p.name);
      if (valid(base)) spots.set(p.name, base);
      state.set(name, 2);
      return !cycle;
    }
    const to = put(valid(at) ? at : [0, 0], ...(of as XY[]));
    if (valid(to)) spots.set(p.name, to);
    else {
      lost.push(p.name);
      if (p.rule === "meet") parallel.push(p.name);
    }
    state.set(name, 2);
    return true;
  };

  for (const p of spec.points) if (p?.name && !state.has(p.name)) visit(p.name);
  return { spots, lost, parallel };
}

export const angleAt = (a: XY, b: XY, c: XY) => (Math.abs(Math.atan2(cross(minus(a, b), minus(c, b)), dot(minus(a, b), minus(c, b)))) * 180) / Math.PI;
export const areaOf = (ps: XY[]) => Math.abs(ps.reduce((n, p, i) => n + cross(p, ps[(i + 1) % ps.length]), 0)) / 2;

const short = (n: number, places: number) => String(Number(n.toFixed(places)));
export function measureOf(kind: GeoShape["kind"], ps: XY[]): string {
  if (kind === "angle") return `${short(angleAt(ps[0], ps[1], ps[2]), 1)}°`;
  return kind === "polygon" ? short(areaOf(ps), 2) : kind === "line" || kind === "ray" ? "" : short(far(ps[0], ps[1]), 2);
}
export const NEEDS: Record<GeoShape["kind"], number> = { segment: 2, line: 2, ray: 2, arrow: 2, circle: 2, polygon: 3, angle: 3 };
