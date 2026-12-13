import type { LineChart as Spec } from "../visual-spec.gen.ts";
import { stackedTo } from "./line-chart-option.ts";

const NEAR_POINT = 18;   // px
const NEAR_LINE = 14;
const NEAR_NAME = 28;

/** What a press on a line chart hit: a point, a line (between its points, or at its name), or else the place along the bottom. `at` is the place along the bottom, in points. */
export function pressed(spec: Spec, toPixel: (at: [number, number]) => number[], at: number, x: number, y: number): string | undefined {
  type Series = Spec["series"][number];
  const xs = [...new Set(spec.series.flatMap((s) => s.points.map((p) => p.x)))];
  const i = Math.round(at);
  if (spec.series.length === 1) return xs[i];
  const value = (s: Series, k: number) => stackedTo(spec, spec.series.indexOf(s), xs[k]);
  const nearest = (far: (s: Series) => number | undefined) => spec.series.map((s) => ({ s, d: far(s) ?? Infinity })).sort((a, b) => a.d - b.d)[0];

  const dot = nearest((s) => {
    const v = value(s, i);
    if (v === undefined) return undefined;
    const p = toPixel([i, v]);
    return Math.hypot(p[0] - x, p[1] - y);
  });
  if (dot.d <= NEAR_POINT) return `${dot.s.name}, ${xs[i]}`;
  const last = xs.length - 1;
  if (at > last) {
    const end = nearest((s) => { const v = value(s, last); return v === undefined ? undefined : Math.abs(toPixel([last, v])[1] - y); });
    return end.d <= NEAR_NAME ? end.s.name : undefined;
  }
  const low = Math.max(0, Math.floor(at));
  const line = nearest((s) => {
    const [a, b] = [value(s, low), value(s, Math.min(low + 1, last))];
    if (a === undefined || b === undefined) return undefined;
    const [ya, yb] = [toPixel([low, a])[1], toPixel([low, b])[1]];
    return Math.abs(ya + (yb - ya) * (at - low) - y);
  });
  return line.d <= NEAR_LINE ? line.s.name : xs[i];
}
