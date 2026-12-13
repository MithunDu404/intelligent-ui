import { formatNumber, uniqueNames, withUnit, type AnySpec } from "./spec-text.ts";
import type { Geometry, Globe, GridRow, Heatmap, Network, Picture, Plot, RadarChart, Scene3D, Table, VisualSpec } from "./visual-spec.gen.ts";
import type { Part } from "./edit-spec.ts";

/** What the app needs to know about a chart made of a plain list, such as slices or stages. Picking, editing, copying,
 *  checking and the table view all work from this, so a new chart needs nothing else. */
interface Listed {
  list: string; one: string;
  name: (row: Row, spec: never) => string;
  /** Its columns: where the cell is kept, its heading, whether it holds numbers, and whether it may be empty. */
  columns: (spec: never) => Column[];
  /** The one number of a part, when it has just one. */
  value?: string;
  detail?: (row: Row, spec: never) => string;
}
interface Column { key: string; label: string; number: boolean; blank?: boolean }
type Cell = string | number | null;
type Row = Record<string, Cell>;
type Of<C extends VisualSpec["component"]> = Extract<VisualSpec, { component: C }>;

const text = (key: string, label: string, blank?: boolean): Column => ({ key, label, number: false, blank });
const number = (key: string, label: string, blank?: boolean): Column => ({ key, label, number: true, blank });
const plain = (list: string, one: string): Listed => ({
  list, one, value: "value", name: (r) => r.label as string, columns: (s: { unit: string | null }) => [text("label", "Name"), number("value", s.unit ?? "Value")],
});

export const FLOW = " → ";
const LISTS: Partial<Record<VisualSpec["component"], Listed>> = {
  pie_chart: {
    ...plain("slices", "slice"),
    detail: (r, s: Of<"pie_chart">) => {
      const all = s.slices.reduce((n, x) => n + x.value, 0);
      return `${withUnit(r.value as number, s.unit)}${s.unit === "%" || !all ? "" : ` (${formatNumber(Math.round(((r.value as number) / all) * 1000) / 10)}%)`}`;
    },
  },
  funnel: plain("stages", "step"),
  scatter_chart: {
    list: "points", one: "point",
    name: (r) => (r.label as string | null) ?? `${formatNumber(r.x as number)}, ${formatNumber(r.y as number)}`,
    columns: (s: Of<"scatter_chart">) => [text("label", "Name", true), ...(s.points.some((p) => p.group) ? [text("group", "Group", true)] : []),
      number("x", s.x_label), number("y", s.y_label), ...(s.points.some((p) => p.size !== null) ? [number("size", s.size_label ?? "Size", true)] : [])],
    detail: (r, s: Of<"scatter_chart">) => [`${s.x_label} ${formatNumber(r.x as number)}`, `${s.y_label} ${formatNumber(r.y as number)}`,
      ...(r.size === null ? [] : [`${s.size_label ?? "size"} ${formatNumber(r.size as number)}`])].join(", "),
  },
  sankey: {
    list: "flows", one: "flow", value: "value", name: (r) => `${r.source}${FLOW}${r.target}`,
    columns: (s: Of<"sankey">) => [text("source", "From"), text("target", "To"), number("value", s.unit ?? "Value")],
  },
  treemap: {
    list: "items", one: "part", value: "value", name: (r) => r.label as string,
    columns: (s: Of<"treemap">) => [text("label", "Name"), text("parent", "Part of", true), number("value", s.unit ?? "Value", true)],
  },
  box_plot: {
    list: "groups", one: "group", name: (r) => r.label as string,
    columns: () => [text("label", "Name"), number("min", "Lowest"), number("q1", "Lower quarter"), number("median", "Middle"), number("q3", "Upper quarter"), number("max", "Highest")],
    detail: (r, s: Of<"box_plot">) => `middle ${withUnit(r.median as number, s.unit)}, from ${formatNumber(r.min as number)} to ${formatNumber(r.max as number)}`,
  },
  timeline: {
    list: "events", one: "event", name: (r) => r.label as string,
    columns: (s: Of<"timeline">) => [text("label", "What"), text("start", "From"), text("end", "To", true), ...(s.events.some((e) => e.lane) ? [text("lane", "Group", true)] : []), text("note", "Note", true)],
    detail: (r) => [r.start, r.end].filter(Boolean).join(" to "),
  },
  candlestick: {
    list: "candles", one: "day", name: (r) => r.date as string,
    columns: () => [text("date", "Date"), number("open", "Open"), number("high", "High"), number("low", "Low"), number("close", "Close")],
    detail: (r, s: Of<"candlestick">) => `${withUnit(r.open as number, s.unit)} to ${withUnit(r.close as number, s.unit)}`,
  },
};

export type Gridded = Heatmap | RadarChart;
/** A chart with a number for each pair of a row and a column. */
export const isGridded = (spec: AnySpec): spec is Gridded => spec.component === "heatmap" || spec.component === "radar_chart";
export const columnsOf = (spec: Gridded) => (spec.component === "heatmap" ? spec.columns : spec.axes.map((a) => a.label));
export const cellName = (row: string, column: string) => `${row}, ${column}`;

const listed = (spec: AnySpec) => LISTS[spec.component as VisualSpec["component"]];
const rowsOf = (spec: AnySpec, kind: Listed) => (spec as unknown as Record<string, Row[]>)[kind.list];
const unitOf = (spec: AnySpec) => (spec as { unit?: string | null }).unit ?? null;

/** Any drawing made of numbers, other than a table. */
const OWN = ["table", "diagram", "map", "math", "code", "plot", "geometry", "drawing", "animation", "photos", "video", "sound", "network", "scene3d", "globe", "molecule", "score"] as const;
export type Chart = Exclude<VisualSpec, { component: (typeof OWN)[number] }>;
export const isChart = (spec: AnySpec): spec is Chart => ![...OWN, "widget"].includes(spec.component);
/** The kinds this file describes: every chart but bars and lines. */
export const isOther = (spec: AnySpec) => isGridded(spec) || !!listed(spec) || spec.component === "gauge";

/** The places a flow chart joins, in the order they come up. */
export const placesOf = (spec: Of<"sankey">) => [...new Set(spec.flows.flatMap((f) => [f.source, f.target]))];
/** How much goes through a place: what comes in, or what leaves when nothing does. */
export function through(spec: Of<"sankey">, place: string): number {
  const sum = (end: "source" | "target") => spec.flows.filter((f) => f[end] === place).reduce((n, f) => n + f.value, 0);
  return Math.max(sum("target"), sum("source"));
}

export function partsOfOther(spec: AnySpec): Part[] {
  const unit = unitOf(spec);
  if (isGridded(spec)) {
    const [rows, columns] = [uniqueNames(spec.rows.map((r) => r.label)), columnsOf(spec)];
    return [...rows.map((name) => ({ name })), ...columns.map((name) => ({ name })),
      ...spec.rows.flatMap((r, i) => columns.flatMap((c, j) => (r.values[j] === null || r.values[j] === undefined ? [] : [{ name: cellName(rows[i], c), detail: withUnit(r.values[j]!, unit), value: r.values[j]! }])))];
  }
  const kind = listed(spec);
  if (!kind) return [];
  const rows = rowsOf(spec, kind);
  const names = uniqueNames(rows.map((r) => kind.name(r, spec as never)));
  const parts = rows.map((r, i): Part => {
    const value = kind.value ? r[kind.value] : undefined;
    return { name: names[i], detail: kind.detail?.(r, spec as never) ?? (typeof value === "number" ? withUnit(value, unit) : undefined), ...(typeof value === "number" && { value }) };
  });
  return spec.component === "sankey" ? [...placesOf(spec).map((name) => ({ name, detail: withUnit(through(spec, name), unit) })), ...parts] : parts;
}

/** Only the parts that `has` says yes to. `names` are the ones that were asked for. */
export function keepOther(spec: AnySpec, names: string[], has: (name: string) => boolean): { spec: AnySpec; left: number } {
  if (isGridded(spec)) {
    const columns = columnsOf(spec);
    const rows = uniqueNames(spec.rows.map((r) => r.label));
    if (names.every((n) => rows.includes(n))) { const next = spec.rows.filter((_, i) => has(rows[i])); return { spec: { ...spec, rows: next }, left: next.length }; }
    if (!names.every((n) => columns.includes(n))) throw new Error("Name whole rows or whole columns.");
    const stay = columns.map(has);
    const only = <T,>(list: T[]) => list.filter((_, j) => stay[j]);
    const next: GridRow[] = spec.rows.map((r) => ({ ...r, values: only(r.values) }));
    const left = stay.filter(Boolean).length;
    return { spec: spec.component === "heatmap" ? { ...spec, columns: only(spec.columns), rows: next } : { ...spec, axes: only(spec.axes), rows: next }, left: spec.component === "radar_chart" && left < 3 ? 0 : left };
  }
  const kind = listed(spec);
  if (!kind) throw new Error("This has no parts to take away.");
  const rows = rowsOf(spec, kind);
  const own = uniqueNames(rows.map((r) => kind.name(r, spec as never)));
  let stay = own.map(has);
  if (spec.component === "sankey") {
    const places = placesOf(spec);
    const keep = names.some((n) => has(n));   // only these, rather than without them
    stay = spec.flows.map((f, i) => {
      const named = names.includes(own[i]) || names.some((n) => places.includes(n) && (f.source === n || f.target === n));
      return keep ? named : !named;
    });
  }
  if (spec.component === "treemap") {
    const gone = names.some((n) => has(n)) ? null : new Set(names);
    const up = (i: number): string[] => { const out: string[] = []; for (let at = i; at >= 0 && out.length <= rows.length; at = spec.items.findIndex((x) => x.label === spec.items[at].parent)) out.push(own[at]); return out; };
    // Taking a part away takes what is in it too. Keeping one keeps what is in it and what it is in.
    stay = own.map((name, i) => (gone ? !up(i).some((n) => gone.has(n)) : up(i).some((n) => names.includes(n)) || names.some((n) => up(own.indexOf(n)).includes(name))));
  }
  const next = rows.filter((_, i) => stay[i]);
  return { spec: { ...spec, [kind.list]: next } as AnySpec, left: next.length };
}

const cell = (v: Cell | undefined, format: (n: number) => string) => (v === null || v === undefined ? "" : typeof v === "number" ? format(v) : v);

/** The chart as a table. Its first column names the parts. */
export function tableOfOther(spec: Chart, format: (n: number) => string): Table {
  const table = (columns: string[], rows: string[][]): Table => ({ component: "table", title: spec.title, columns: columns.map((label, i) => ({ key: `c${i}`, label })), rows });
  if (isGridded(spec)) return table(["Name", ...columnsOf(spec)], spec.rows.map((r) => [r.label, ...columnsOf(spec).map((_, j) => cell(r.values[j], format))]));
  if (spec.component === "gauge") return table(["Name", spec.unit ?? "Value"], [[spec.title, format(spec.value)]]);
  const kind = listed(spec)!;
  const columns = kind.columns(spec as never);
  const rest = spec.component === "sankey" ? columns.slice(2) : columns.slice(1);
  return table([spec.component === "sankey" ? "Flow" : "Name", ...rest.map((c) => c.label)], rowsOf(spec, kind).map((r) => [kind.name(r, spec as never), ...rest.map((c) => cell(r[c.key], format))]));
}

/** The cells to type in, and how to put them back. */
export interface Sheet { columns: string[]; heads: boolean[]; numeric: boolean[]; blank: boolean[]; rows: string[][]; back: (columns: string[], rows: Cell[][]) => AnySpec }
export function sheetOf(spec: AnySpec): Sheet | null {
  if (isGridded(spec)) {
    const columns = columnsOf(spec);
    const radar = spec.component === "radar_chart";
    return {
      columns: ["Name", ...columns], heads: [false, ...columns.map(() => true)], numeric: [false, ...columns.map(() => true)], blank: [false, ...columns.map(() => !radar)],
      rows: spec.rows.map((r) => [r.label, ...columns.map((_, j) => cell(r.values[j], String))]),
      back: (heads, rows) => {
        const next = rows.map(([label, ...values]) => ({ label: String(label), values: values as (number | null)[] }));
        const highest = (j: number) => Math.max(...next.map((r) => r.values[j] ?? 0));
        return spec.component === "heatmap" ? { ...spec, columns: heads.slice(1), rows: next }
          : { ...spec, rows: next, axes: spec.axes.map((a, j) => ({ label: heads[j + 1], max: Math.max(a.max, highest(j)) })) };
      },
    };
  }
  const kind = listed(spec);
  if (!kind) return null;
  const columns = kind.columns(spec as never);
  const empty: Row = spec.component === "scatter_chart" ? { label: null, group: null, size: null } : {};
  return {
    columns: columns.map((c) => c.label), heads: columns.map(() => false), numeric: columns.map((c) => c.number), blank: columns.map((c) => !!c.blank),
    rows: rowsOf(spec, kind).map((r) => columns.map((c) => cell(r[c.key], String))),
    back: (_heads, rows) => ({ ...spec, [kind.list]: rows.map((r) => ({ ...empty, ...Object.fromEntries(columns.map((c, j) => [c.key, r[j] === "" ? null : r[j]])) })) }) as AnySpec,
  };
}

const MARKS = { point: "Point", tangent: "Tangent", area: "Area", vertical: "Upright line", horizontal: "Level line" };
export const curveNames = (spec: Plot) => uniqueNames(spec.curves.map((c) => c.label ?? c.formula));
export const markNames = (spec: Plot) => uniqueNames((spec.marks ?? []).map((m) => m.label ?? MARKS[m.kind]));
const SIDES: Record<number, string> = { 3: "Triangle", 4: "Four-sided shape" };
export const shapeNames = (spec: Geometry) => uniqueNames(spec.shapes.map(({ kind, points, label }) => {
  const letters = points.join("");
  return label ?? (kind === "angle" ? `Angle ${letters}` : kind === "circle" ? `Circle around ${points[0]}` : kind === "polygon" ? `${SIDES[points.length] ?? "Shape"} ${letters}` : letters);
}));
/** The named parts of a drawing, with their names told apart. Unnamed ones are background. */
export const pictureNames = (spec: Pick<Picture, "parts">) => {
  const names = uniqueNames(spec.parts.flatMap((p) => p.name ?? []));
  return spec.parts.map((p) => (p.name ? names.shift()! : null));
};

export const solidNames = (spec: Scene3D) => { const names = uniqueNames(spec.solids.flatMap((s) => s.name ?? [])); return spec.solids.map((s) => (s.name ? names.shift()! : null)); };
/** Links go by name, so a second one with the same name is the same one. */
export const nodesOf = (spec: Network) => [...new Map([...spec.nodes].reverse().map((n) => [n.name, n])).values()].reverse();

/** The places, arcs and countries of a globe. A city and a country may share a name, so all are told apart together. */
export function globeNames(spec: Globe) {
  const all = uniqueNames([...spec.places.map((p) => p.name), ...spec.arcs.map((a) => `${a.source}${FLOW}${a.target}`), ...spec.countries.map((c) => c.name)]);
  return { places: all.splice(0, spec.places.length), arcs: all.splice(0, spec.arcs.length), countries: all };
}

/** What one part is called, and how many have arrived, for a visual still being written. */
export function countOfOther(spec: { component?: string } | undefined): [number | undefined, string] {
  const s = spec as Record<string, unknown[] | undefined> | undefined;
  if (spec?.component === "heatmap" || spec?.component === "radar_chart") return [s!.rows?.length, "row"];
  if (spec?.component === "drawing" || spec?.component === "animation") return [s!.parts?.length, "part"];
  if (spec?.component === "globe") return [(s!.places?.length ?? 0) + (s!.countries?.length ?? 0), "place"];
  const own = ({ photos: ["photos", "photo"], sound: ["tones", "tone"], network: ["nodes", "name"], scene3d: ["solids", "part"] } as Record<string, [string, string]>)[spec?.component ?? ""];
  if (own) return [s![own[0]]?.length, own[1]];
  const kind = LISTS[spec?.component as VisualSpec["component"]];
  return kind ? [s![kind.list]?.length, kind.one] : [0, ""];
}
const PARTS: Record<string, string> = { heatmap: "square", radar_chart: "point", plot: "curve", geometry: "line", drawing: "name", animation: "name", photos: "photo", sound: "note", network: "name", scene3d: "name", globe: "place", molecule: "part" };
export const partName = (component: string) => (PARTS[component] ?? LISTS[component as VisualSpec["component"]]?.one);

/** These numbers can't be drawn this way. The message is for the user. */
export class CannotDraw extends Error {}
