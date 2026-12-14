import Ajv from "ajv";
import schema from "./visual_spec.schema.json" with { type: "json" };
import { uniqueNames } from "./spec-text.ts";
import type { Code, LineChart, VisualSpec } from "./visual-spec.gen.ts";

// Made from the server's models, which check a new visual first (server/schemas/check.py). Here it also guards what comes out of saved chats.
const ajv = new Ajv.default({ allErrors: true, strict: false });
const check = ajv.compile<VisualSpec>(schema);

const apart = new WeakMap<LineChart, LineChart>();
/** A line with two values for one date gets "Mar (1)" and "Mar (2)", so that neither is lost. */
function toldApart(spec: LineChart): LineChart {
  if (spec.series.every((s) => new Set(s.points.map((p) => p.x)).size === s.points.length)) return spec;
  if (!apart.has(spec)) apart.set(spec, { ...spec, series: spec.series.map((s) => { const names = uniqueNames(s.points.map((p) => p.x)); return { ...s, points: s.points.map((p, i) => ({ ...p, x: names[i] })) }; }) });
  return apart.get(spec)!;
}

const split = new WeakMap<Code, Code>();
/** A line of code that has line breaks in it is several, and the notes below it move down with theirs. */
function inLines(spec: Code): Code {
  if (!spec.lines.some((l) => /[\r\n]/.test(l))) return spec;
  if (!split.has(spec)) {
    const parts = spec.lines.map((l) => l.replace(/\r?\n$|\r$/, "").split(/\r\n|\r|\n/));
    const before = (line: number) => parts.slice(0, Math.max(0, line - 1)).reduce((n, p) => n + p.length, 0) + 1;
    split.set(spec, { ...spec, lines: parts.flat(), notes: spec.notes?.map((n) => (n.line >= 1 && n.line <= parts.length ? { ...n, line: before(n.line) } : { ...n, line: 0 })) ?? null });
  }
  return split.get(spec)!;
}

export function validateSpec(spec: unknown): { ok: true; spec: VisualSpec } | { ok: false; errors: string[] } {
  if (check(spec)) return { ok: true, spec: spec.component === "line_chart" ? toldApart(spec) : spec.component === "code" ? inLines(spec) : spec };
  return { ok: false, errors: (check.errors ?? []).map((e) => `${e.instancePath || "/"} ${e.message}`) };
}

/** The lists of the visuals that take long to write, in the order they are written. */
const GROWS: Record<string, string[]> = {
  bar_chart: ["bars"], pie_chart: ["slices"], funnel: ["stages"], scatter_chart: ["points"], sankey: ["flows"], treemap: ["items"], box_plot: ["groups"], candlestick: ["candles"], heatmap: ["columns", "rows"], radar_chart: ["axes", "rows"],
  table: ["columns", "rows"], code: ["lines", "notes"], plot: ["curves", "marks", "sliders"], geometry: ["points", "shapes"], network: ["nodes", "links"],
  timeline: ["events"], drawing: ["parts"], animation: ["parts", "steps"], photos: ["photos"], globe: ["places", "arcs", "countries"], scene3d: ["solids"],
};
/** What such a visual is without the pieces that come last. */
const REST: Record<string, object> = { code: { notes: [] }, plot: { marks: [], sliders: [] }, geometry: { shapes: [], note: null }, network: { links: [] }, animation: { steps: [], loop: false }, globe: { unit: null, places: [], arcs: [], countries: [], view: null }, scene3d: { view: null } };
/** A visual that is still being written, without the piece that is only half there. */
export function finishedSoFar(spec: unknown): unknown {
  const { component } = (spec ?? {}) as { component?: string };
  const lists = component && Object.hasOwn(GROWS, component) ? GROWS[component] : [];
  const now = Object.entries(spec ?? {}).filter(([key, value]) => lists.includes(key) && Array.isArray(value)).at(-1)?.[0];   // in the order they were written
  if (!now) return spec;
  const whole: Record<string, unknown> = { ...REST[component!], ...(spec as object) };
  whole[now] = (whole[now] as unknown[]).slice(0, -1);
  return lists.some((l) => (whole[l] as unknown[] | undefined)?.length) ? whole : spec;
}
