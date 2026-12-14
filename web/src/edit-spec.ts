import { countOfOther, curveNames, markNames, pictureNames, shapeNames, isChart, globeNames, isGridded, isOther, keepOther, leavesOf, nodesOf, partsOfOther, problemOf, sheetOf, sidesOf, solidNames, MOST_TONES } from "./kinds.ts";
import { asciiNumber, cellNumber, cellUnit, chartAsTable, formatNumber, readableLabels, sortRows, uniqueNames, withUnit, xsOf, type AnySpec } from "./spec-text.ts";
import { stackedTo } from "./components/line-chart-option.ts";
import type { BarChart, LineChart, Table } from "./visual-spec.gen.ts";

/** Changes the app makes itself, at once and without touching a number. */
export const CHANGES = ["as_bars", "as_lines", "as_area", "as_stacked", "as_pie", "as_table", "only", "leave_out", "highlight", "largest_first", "smallest_first", "rename", "no_highlight"] as const;
export type Change = (typeof CHANGES)[number];
export interface Changed { spec: AnySpec; marked?: string[]; what: string }

/** A part of a visual that can be picked. A point on one of several lines is named "Delhi, Mar". */
export interface Part { name: string; detail?: string; value?: number }
const point = (series: string, x: string) => `${series}, ${x}`;

/** Names as they are written on the chart: "1 Jan" for 2026-01-01. */
function written(spec: AnySpec): (name: string) => string {
  const raw = spec.component === "bar_chart" ? spec.bars.map((b) => b.label) : spec.component === "line_chart" ? xsOf(spec) : spec.component === "heatmap" ? spec.columns : spec.component === "candlestick" ? spec.candles.map((c) => c.date) : null;
  if (!raw) return (name) => name;
  const names = uniqueNames(raw);
  const neat = new Map(uniqueNames(readableLabels(raw)).map((l, i) => [names[i], l]));
  const ends = (spec.component === "line_chart" ? spec.series.map((s) => s.name) : spec.component === "heatmap" ? sidesOf(spec)[0] : []).map((name) => `${name}, `);
  return (name) => {
    const start = neat.has(name) ? "" : ends.find((e) => name.startsWith(e) && neat.has(name.slice(e.length))) ?? "";
    return start + (neat.get(name.slice(start.length)) ?? name.slice(start.length));
  };
}

export function partsOf(spec: AnySpec): Part[] {
  switch (spec.component) {
    case "bar_chart": { const names = uniqueNames(spec.bars.map((b) => b.label)); return spec.bars.map((b, i) => ({ name: names[i], detail: withUnit(b.value, spec.unit), value: b.value })); }
    case "line_chart":
      if (spec.series.length === 1) return spec.series[0].points.map((p) => ({ name: p.x, detail: withUnit(p.y, spec.unit), value: p.y }));
      return [...spec.series.map((s) => ({ name: s.name })), ...xsOf(spec).map((x) => ({ name: x })),
        ...spec.series.flatMap((s) => s.points.map((p) => ({ name: point(s.name, p.x), detail: withUnit(p.y, spec.unit), value: p.y })))];
    case "table": { const names = uniqueNames(spec.rows.map((r) => r[0])); return spec.rows.map((r, i) => ({ name: names[i], detail: r.slice(1).filter(Boolean).join(", ") || undefined })); }
    case "map": { const names = uniqueNames(spec.markers.map((m) => m.name)); return spec.markers.map((m, i) => ({ name: names[i], detail: m.note ?? undefined })); }
    case "code": return spec.lines.map((line, i) => ({ name: `Line ${i + 1}`, detail: line.trim() || undefined }));
    case "plot": return [...curveNames(spec).map((name, i) => ({ name, detail: spec.curves[i].label ? spec.curves[i].formula : undefined })), ...markNames(spec).map((name) => ({ name }))];
    case "geometry": return [...spec.points.map((p) => ({ name: p.name })), ...shapeNames(spec).map((name) => ({ name }))];
    case "drawing": case "animation": return pictureNames(spec).flatMap((name, i) => (name ? [{ name, detail: spec.parts[i].note ?? undefined }] : []));
    case "photos": { const names = uniqueNames(spec.photos.map((p) => p.query)); return spec.photos.map((p, i) => ({ name: names[i], detail: p.caption })); }
    case "sound": { const tones = (spec.tones ?? []).slice(0, MOST_TONES); const names = uniqueNames(tones.map((t) => t.note ?? (t.hz ? `${t.hz} Hz` : "Noise"))); return tones.map((t, i) => ({ name: names[i], detail: `at ${formatNumber(t.start)} s` })); }
    case "network": return nodesOf(spec).map((n) => ({ name: n.name, detail: n.note ?? n.group ?? undefined }));
    case "scene3d": return solidNames(spec).flatMap((name, i) => (name ? [{ name, detail: spec.solids[i].note ?? undefined }] : []));
    case "globe": {
      const names = globeNames(spec);
      const say = (x: { value: number | null; note: string | null }) => [x.value === null ? "" : withUnit(x.value, spec.unit), x.note].filter(Boolean).join(". ") || undefined;
      const ends = spec.places.map((p) => p.name.trim().toLowerCase());
      return [...spec.places.flatMap((p, i) => (Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 360 ? [{ name: names.places[i], detail: say(p) }] : [])), ...spec.arcs.flatMap((a, i) => ([a.source, a.target].every((s) => ends.includes(s.trim().toLowerCase())) ? [{ name: names.arcs[i], detail: a.label ?? undefined }] : [])), ...spec.countries.map((c, i) => ({ name: names.countries[i], detail: say(c) }))];
    }
    case "molecule": return (spec.found?.parts ?? []).map((p) => ({ name: p.name, detail: p.note }));
    case "video": case "score": return [];
    default: return partsOfOther(spec);
  }
}

/** Everything that can be named in it: its parts, and the headings of a table. */
export const namesIn = (spec: AnySpec) => [...partsOf(spec).map((p) => p.name), ...(spec.component === "table" ? spec.columns.map((c) => c.label) : [])];

export const listed = (names: string[]) => (names.length < 3 ? names.join(" and ") : names.length === 3 ? `${names[0]}, ${names[1]} and ${names[2]}` : `${names.length} of them`);

/** The rows and columns of a chart with a number for each pair of them. */
function crossed(spec: AnySpec): [string[], string[]] | null {
  if (isGridded(spec)) return sidesOf(spec);
  return spec.component === "line_chart" && spec.series.length > 1 ? [spec.series.map((s) => s.name), xsOf(spec)] : null;
}

/** Whether Only this, Leave out and Highlight make sense for what is picked. */
export function canNarrow(spec: AnySpec, names: string[], kind?: "only" | "leave_out"): boolean {
  if (!names.length) return false;
  const pair = crossed(spec);
  if (pair && !pair.some((known) => names.every((n) => known.includes(n)) && names.length < known.length)) return false;
  if (!pair && spec.component !== "globe" && !isChart(spec) && spec.component !== "table" && spec.component !== "map" && spec.component !== "network") return false;
  const works = (keep: boolean) => {
    try {
      const next = keepWhere(spec, names, keep);
      return (!isChart(next) || !problemOf(next)) && partsOf(next).length < partsOf(spec).length;
    } catch { return false; }
  };
  return kind ? works(kind === "only") : works(true) || works(false);
}

/** The parts a person or the model named, however they wrote them. */
function find(spec: AnySpec, names: string[]): string[] {
  const known = namesIn(spec);
  const plain = (s: string) => s.trim().toLowerCase();
  const neat = written(spec);
  if (!known.length) throw new Error("It has no parts to choose from.");
  if (!names.length) throw new Error(`names is empty. Choose from: ${known.slice(0, 40).join("; ")}`);
  return names.flatMap((n) => {
    const hit = known.find((k) => k === n) ?? known.find((k) => plain(k) === plain(n) || plain(neat(k)) === plain(n));
    if (hit !== undefined) return [hit];
    const same = known.filter((k) => plain(k.replace(/ \(\d+\)$/, "")) === plain(n));   // every part with that name
    if (!same.length) throw new Error(`"${n}" is not in it. Choose from: ${known.slice(0, 40).join("; ")}`);
    return same;
  });
}

function keepWhere(spec: AnySpec, names: string[], keep: boolean): AnySpec {
  const has = (n: string) => names.includes(n) === keep;
  const parts = partsOf(spec).map((p) => p.name);
  let out: AnySpec = spec;
  let left = 0;
  if (spec.component === "bar_chart") { const bars = spec.bars.filter((_, i) => has(parts[i])); left = bars.length; out = { ...spec, bars }; }
  else if (spec.component === "map") { const markers = spec.markers.filter((_, i) => has(parts[i])); left = markers.length; out = { ...spec, markers }; }
  else if (spec.component === "network") {
    const near = new Set(keep ? spec.links.flatMap((l) => (names.includes(l.source) ? [l.target] : names.includes(l.target) ? [l.source] : [])) : []);   // only these, with who they are linked to
    const nodes = nodesOf(spec).filter((n) => has(n.name) || near.has(n.name));
    const stay = new Set(nodes.map((n) => n.name));
    left = nodes.length;
    out = { ...spec, nodes, links: spec.links.filter((l) => stay.has(l.source) && stay.has(l.target) && (!keep || names.includes(l.source) || names.includes(l.target))) };
  } else if (spec.component === "globe") {
    const own = globeNames(spec);
    const hit = spec.arcs.filter((_, i) => names.includes(own.arcs[i]));
    const plain = (s: string) => s.trim().toLowerCase();
    const ends = new Set(keep ? hit.flatMap((a) => [plain(a.source), plain(a.target)]) : []);   // a flight stays with the cities it joins
    const places = spec.places.filter((p, i) => has(own.places[i]) || ends.has(plain(p.name)));
    const there = new Set(places.map((p) => plain(p.name)));
    const countries = spec.countries.filter((_, i) => has(own.countries[i]));
    left = places.length + countries.length;
    out = { ...spec, view: keep ? null : spec.view, places, countries, arcs: spec.arcs.filter((a, i) => there.has(plain(a.source)) && there.has(plain(a.target)) && (keep ? !hit.length || hit.includes(a) : has(own.arcs[i]))) };
  } else if (spec.component === "line_chart") {
    const dots = spec.series.length > 1 && names.every((n) => spec.series.some((s) => s.points.some((p) => point(s.name, p.x) === n)));
    const series = (dots ? spec.series.map((s) => ({ ...s, points: s.points.filter((p) => has(point(s.name, p.x))) }))
      : spec.series.some((s) => names.includes(s.name))
      ? spec.series.filter((s) => has(s.name))
      : spec.series.map((s) => ({ ...s, points: s.points.filter((p) => has(p.x)) }))).filter((s) => s.points.length);
    left = series.reduce((n, s) => n + s.points.length, 0);
    out = { ...spec, series };
  } else if (spec.component === "table") {
    const columns = spec.columns.map((c) => c.label);
    if (names.every((n) => columns.includes(n))) {
      const stay = columns.map((c, i) => i === 0 || has(c));
      left = stay.filter(Boolean).length - 1;
      out = { ...spec, columns: spec.columns.filter((_, i) => stay[i]), rows: spec.rows.map((r) => r.filter((_, i) => stay[i])) };
    } else { const rows = spec.rows.filter((_, i) => has(parts[i])); left = rows.length; out = { ...spec, rows }; }
  } else if (isOther(spec)) ({ spec: out, left } = keepOther(spec, names, has));
  else throw new Error("Only charts, tables, maps, globes and networks can do that. Use show_visual with replaces instead.");
  if (!left) throw new Error("That would leave nothing to show.");
  return out;
}

function asBars(spec: AnySpec, names: string[]): AnySpec {
  if (spec.component === "pie_chart" || spec.component === "funnel") return { component: "bar_chart", title: spec.title, unit: spec.unit, bars: spec.component === "funnel" ? spec.stages : spec.slices };
  if (spec.component === "treemap") return { component: "bar_chart", title: spec.title, unit: spec.unit, bars: leavesOf(spec) };
  if (spec.component === "line_chart") {
    if (spec.series.length > 1) return { ...spec, look: "bars" };
    return { component: "bar_chart", title: spec.title, unit: spec.unit, bars: spec.series[0].points.map((p) => ({ label: p.x, value: p.y })) };
  }
  if (spec.component !== "table") throw new Error("Only a line chart or a table can become bars.");
  const numeric = spec.columns.map((_, j) => j).filter((j) => j > 0 && spec.rows.length > 0 && spec.rows.every((r) => cellNumber(r[j] ?? "") !== null));
  const wanted = names.length ? spec.columns.findIndex((c) => c.label.toLowerCase() === names[0].trim().toLowerCase()) : numeric[0];
  if (wanted === undefined || !numeric.includes(wanted)) {
    throw new Error(numeric.length ? `Name a column of numbers: ${numeric.map((j) => spec.columns[j].label).join("; ")}` : "The table has no column made only of numbers.");
  }
  const units = [...new Set(spec.rows.map((r) => cellUnit(r[wanted])).filter(Boolean))];
  if (units.length > 1) throw new Error(`"${spec.columns[wanted].label}" mixes ${units.join(", ")}, so bars would be wrong. Draw it again with one unit.`);
  return { component: "bar_chart", title: `${spec.title}: ${spec.columns[wanted].label}`, unit: units[0] ?? null, bars: spec.rows.map((r) => ({ label: r[0], value: cellNumber(r[wanted])! })) };
}

function asPie(spec: AnySpec, names: string[]): AnySpec {
  const bars = spec.component === "bar_chart" ? spec : asBars(spec, names);
  if (bars.component !== "bar_chart") throw new Error("It has several series, and a pie shows only one. Keep one first.");
  if (bars.bars.some((b) => b.value < 0) || !bars.bars.some((b) => b.value > 0)) throw new Error("A pie needs values above zero.");
  return { component: "pie_chart", title: bars.title, unit: bars.unit, slices: bars.bars };
}

function asLines(spec: AnySpec, names: string[]): LineChart {
  if (spec.component === "line_chart") return { ...spec, look: "lines" };
  const bars = spec.component === "table" ? (asBars(spec, names) as BarChart) : spec;
  if (bars.component !== "bar_chart") throw new Error("Only a bar chart or a table can become a line chart.");
  return { component: "line_chart", title: bars.title, unit: bars.unit, series: [{ name: bars.title, points: bars.bars.map((b) => ({ x: b.label, y: b.value })) }] };
}

function sorted(spec: AnySpec, names: string[], down: boolean): AnySpec {
  const by = (a: { value: number }, b: { value: number }) => (down ? b.value - a.value : a.value - b.value);
  if (spec.component === "bar_chart") return { ...spec, bars: [...spec.bars].sort(by) };
  if (spec.component === "box_plot") return { ...spec, groups: [...spec.groups].sort((a, b) => (down ? b.median - a.median : a.median - b.median)) };
  if (spec.component === "line_chart" && spec.look?.endsWith("bars")) {
    const xs = xsOf(spec);
    if (spec.series.some((s) => s.points.length < xs.length)) throw new Error("Some bars are missing, so they can't be put in order.");
    const total = (x: string) => spec.series.reduce((n, s) => n + s.points.find((p) => p.x === x)!.y, 0);
    const order = xs.map((x) => ({ x, value: total(x) })).sort(by).map((o) => o.x);
    return { ...spec, series: spec.series.map((s) => ({ ...s, points: order.map((x) => s.points.find((p) => p.x === x)!) })) };
  }
  if (spec.component !== "table") throw new Error("Only bars, box plots and tables can be sorted.");
  const numeric = (j: number) => spec.rows.every((r) => !r[j] || cellNumber(r[j]) !== null);
  const named = names.length ? spec.columns.findIndex((c) => c.label.toLowerCase() === names[0].trim().toLowerCase()) : -1;
  if (names.length && named < 0) throw new Error(`There is no such column. Choose from: ${spec.columns.map((c) => c.label).join("; ")}`);
  const column = named >= 0 ? named : Math.max(0, spec.columns.findIndex((_, j) => j > 0 && numeric(j)));
  return { ...spec, rows: sortRows(spec.rows, column, numeric(column), down).map((i) => spec.rows[i]) };
}

export function change(spec: AnySpec, kind: Change, names: string[] = [], title = ""): Changed {
  switch (kind) {
    case "as_bars": return { spec: asBars(spec, names), what: "Shown as bars" };
    case "as_lines": { const lines = asLines(spec, names); return { spec: lines, what: lines.series.length > 1 ? "Shown as lines" : "Shown as a line" }; }
    case "as_area": return { spec: { ...asLines(spec, names), look: "area" }, what: "Shown as an area" };
    case "as_stacked": {
      const lines = asLines(spec, names);
      if (lines.series.length < 2) throw new Error("Stacking needs two or more series.");
      const bars = spec.component === "line_chart" && (spec.look === "bars" || spec.look === "stacked_bars");
      return { spec: { ...lines, look: bars ? "stacked_bars" : "stacked_area" }, what: "Stacked" };
    }
    case "as_pie": return { spec: asPie(spec, names), what: "Shown as a pie" };
    case "as_table": {
      if (!isChart(spec)) throw new Error("Only a chart can become a table.");
      return { spec: chartAsTable(spec), what: "Shown as a table" };
    }
    case "only": { const hit = find(spec, names); return { spec: keepWhere(spec, hit, true), what: `Only ${listed(hit.map(written(spec)))}` }; }
    case "leave_out": { const hit = find(spec, names); return { spec: keepWhere(spec, hit, false), what: `Without ${listed(hit.map(written(spec)))}` }; }
    case "highlight": {
      if (!isChart(spec) && spec.component !== "table" && spec.component !== "map" && spec.component !== "network" && spec.component !== "globe" && spec.component !== "scene3d") throw new Error("Only charts, tables, maps, globes, networks and 3D scenes can highlight a part.");
      const hit = find(spec, names);
      return { spec, marked: hit, what: `${listed(hit.map(written(spec)))} highlighted` };
    }
    case "no_highlight": return { spec, marked: [], what: "Highlight taken off" };
    case "largest_first": return { spec: sorted(spec, names, true), what: "Largest first" };
    case "smallest_first": return { spec: sorted(spec, names, false), what: "Smallest first" };
    case "rename": {
      if (!title.trim() || spec.component === "math") throw new Error("Give the new title. A formula has none.");
      return { spec: { ...spec, title: title.trim() }, what: "Renamed" };
    }
  }
}

/** What the app can work out about two or more picked numbers. */
export function factsOf(spec: AnySpec, names: string[]): string {
  if (!isChart(spec) || !("unit" in spec) || spec.component === "treemap" || spec.component === "radar_chart") return "";
  const chosen = partsOf(spec).filter((p) => p.value !== undefined && names.includes(p.name));
  if (names.length < 2 || chosen.length !== names.length) return "";
  const rate = /^[%°]/.test(spec.unit ?? "");   // rates can't be added up
  const sum = chosen.reduce((n, p) => n + p.value!, 0);
  const average = `verage ${withUnit(Math.round((sum / chosen.length) * 100) / 100, spec.unit)}`;
  if (chosen.length > 2) return rate ? `A${average}` : `Total ${withUnit(sum, spec.unit)}, a${average}`;
  const neat = written(spec);
  const [a, b] = chosen;
  const by = b.value! - a.value!;
  if (!by) return "They are the same";
  const size = spec.unit === "%" ? `${formatNumber(Math.abs(by))} points` : withUnit(Math.abs(by), spec.unit);
  const share = rate || a.value! <= 0 ? "" : ` (${by > 0 ? "+" : "−"}${formatNumber(Math.round((Math.abs(by) / a.value!) * 100))}%)`;
  return `${neat(b.name)} is ${size} ${by > 0 ? "more" : "less"} than ${neat(a.name)}${share}`;
}

/** What is different in a later version of a visual, in words: "Dec added. Jul was 120, now 130". */
export function changesBetween(before: AnySpec, after: AnySpec): string {
  const [was, is] = [partsOf(before), partsOf(after)];
  const many = [before, after].some((s) => crossed(s));
  const whole = (s: AnySpec, parts: Part[]) => (many && s.component === "line_chart" ? [...s.series.map((x) => x.name), ...xsOf(s)] : crossed(s)?.flat() ?? parts.map((p) => p.name));   // lines and dates, rather than each point
  const [a, b] = [whole(before, was), whole(after, is)];
  const [neatWas, neat] = [written(before), written(after)];
  const added = b.filter((n) => !a.includes(n)).map(neat);
  const gone = a.filter((n) => !b.includes(n)).map(neatWas);
  const old = new Map(was.map((p) => [p.name, p.detail]));
  const changed = is.filter((p) => p.detail && old.get(p.name) && before.component === after.component && old.get(p.name) !== p.detail)
    .filter((p) => p.value === undefined || was.find((w) => w.name === p.name)!.value !== p.value);
  return [
    added.length && `${listed(added)} added`, gone.length && `${listed(gone)} left out`,
    changed.length > 2 ? `${changed.length} numbers changed` : changed.map((p) => `${neat(p.name)} was ${old.get(p.name)}, now ${p.detail}`).join(". "),
  ].filter(Boolean).join(". ");
}

/** The totals of two charts that can be compared, where adding up makes sense. */
export function totalsOf(a: AnySpec, b: AnySpec): string {
  if (!("unit" in a) || (a.component !== "bar_chart" && a.component !== "line_chart") || !sharedScale(a, b) || /^[%°]/.test(a.unit ?? "")) return "";
  const [x, y] = [a, b].map((s) => partsOf(s).reduce((n, p) => n + (p.value ?? 0), 0));
  return `Total ${withUnit(x, a.unit)} against ${withUnit(y, a.unit)}`;
}

/* ---------- editing the numbers by hand ---------- */

/** What the data editor shows. `unit` is null where a visual has none, and `heads` says which headings can be changed. */
export interface Grid { title: string; unit: string | null; columns: string[]; rows: string[][]; numeric: boolean[]; heads: boolean[]; blank: boolean[]; fixed?: boolean }
type Editable = BarChart | LineChart | Table;
export const canEdit = (spec: AnySpec) => ["bar_chart", "line_chart", "table"].includes(spec.component) || sheetOf(spec) !== null;

export function toGrid(given: AnySpec): Grid {
  const sheet = sheetOf(given);
  if (sheet) return { title: (given as { title: string }).title, unit: "unit" in given ? given.unit ?? "" : null, columns: sheet.columns, rows: sheet.rows, numeric: sheet.numeric, heads: sheet.heads, blank: sheet.blank, ...(sheet.fixed && { fixed: true }) };
  const spec = given as Editable;
  const t = spec.component === "table" ? spec : chartAsTable(spec, String);
  const table = spec.component === "table";
  return {
    title: spec.title, unit: table ? null : spec.unit ?? "", heads: t.columns.map((_, j) => table || (j > 0 && spec.component === "line_chart" && spec.series.length > 1)),
    columns: t.columns.map((c) => c.label), rows: t.rows.map((r) => t.columns.map((_, j) => r[j] ?? "")), numeric: t.columns.map((_, j) => !table && j > 0),
    blank: t.columns.map((_, j) => table || (j > 0 && spec.component === "line_chart" && spec.series.length > 1)),
  };
}

const typedNumber = (cell: string) => { const s = asciiNumber(cell).replace(/[,\s]/g, ""); const n = Number(s); return s && Number.isFinite(n) ? n : null; };
export const rowNeedsValue = (spec: AnySpec, row: string[]) => spec.component === "line_chart" && row.some((c) => c.trim()) && row.slice(1).every((c) => !c.trim());
export const badCell = (grid: Pick<Grid, "numeric" | "blank">, cell: string, column: number) =>
  (cell.trim() ? grid.numeric[column] && typedNumber(cell) === null : !grid.blank[column]);

/** Puts an edited grid back. Call it only when no cell is bad. Rows left wholly empty are dropped. */
export function fromGrid(given: AnySpec, grid: Grid): AnySpec {
  const rows = grid.rows.filter((r) => r.some((c) => c.trim()));
  const title = grid.title.trim() || (given as { title: string }).title;
  const head = (j: number, was: string) => grid.columns[j].trim() || was;
  const sheet = sheetOf(given);
  if (sheet) {
    const cells = rows.map((r) => r.map((c, j) => (grid.numeric[j] ? typedNumber(c) : c.trim())));
    return { ...sheet.back(sheet.columns.map((was, j) => head(j, was)), cells), title, ...(grid.unit !== null && { unit: grid.unit.trim() || null }) } as AnySpec;
  }
  const spec = given as Editable;
  if (spec.component === "table") return { ...spec, title, columns: spec.columns.map((c, j) => ({ ...c, label: head(j, c.label) })), rows };
  const unit = grid.unit?.trim() || null;
  if (spec.component === "bar_chart") return { ...spec, title, unit, bars: rows.map((r) => ({ label: r[0].trim(), value: typedNumber(r[1])! })) };
  return { ...spec, title, unit, series: spec.series.map((s, i) => ({ ...s, ...(grid.heads[i + 1] && { name: head(i + 1, s.name) }), points: rows.flatMap((r) => { const y = typedNumber(r[i + 1]); return y === null ? [] : [{ x: r[0].trim(), y }]; }) })) };
}

/** Cells copied from a sheet, laid over the grid from where they were pasted. */
export function pasteInto(rows: string[][], width: number, at: [number, number], text: string): string[][] {
  const out = rows.map((r) => [...r]);
  text.replace(/\r?\n$/, "").split(/\r?\n/).forEach((line, i) => {
    out[at[0] + i] ??= Array<string>(width).fill("");
    line.split("\t").forEach((cell, j) => { if (at[1] + j < width) out[at[0] + i][at[1] + j] = cell.trim(); });
  });
  return out;
}

/** "Nov: 390" for one part, "Jul and Nov" for more. */
export function partLabel(spec: AnySpec | undefined, names: string[]): string {
  const part = names.length === 1 && spec ? partsOf(spec).find((p) => p.name === names[0]) : undefined;
  const neat = spec ? names.map(written(spec)) : names;
  return part?.detail && spec?.component !== "table" ? `${neat[0]}: ${part.detail}` : listed(neat);
}

/** How far a half-drawn visual has got, in words. */
export function progressOf(spec: unknown): string {
  const s = spec as { component?: string; bars?: unknown[]; rows?: unknown[]; markers?: unknown[]; series?: { points?: unknown[] }[] } | undefined;
  const other = countOfOther(s);
  const [n, one] = other[1] ? other : s?.component === "bar_chart" ? [s.bars?.length, "bar"] : s?.component === "table" ? [s.rows?.length, "row"] : s?.component === "map" ? [s.markers?.length, "place"]
    : s?.component === "line_chart" ? [s.series?.reduce((sum, x) => sum + (x.points?.length ?? 0), 0), "point"] : [0, ""];
  return n ? `, ${formatNumber(n)} ${one}${n === 1 ? "" : "s"} so far` : "";
}

/** The next round number away from zero: 450 becomes 500. */
function roundOut(n: number): number {
  if (!n) return 0;
  const step = 10 ** Math.floor(Math.log10(Math.abs(n)));
  const times = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((t) => t * step >= Math.abs(n))!;
  return Math.sign(n) * times * step;
}

/** Round ends just beyond the values, for an axis that need not start at zero. */
function around(values: number[]): [number, number] {
  const [low, high] = [Math.min(...values), Math.max(...values)];
  const step = roundOut((high - low) / 5) || 1;
  return [Math.floor(low / step) * step, Math.ceil(high / step) * step].map((n) => Number(n.toPrecision(12))) as [number, number];
}

/** One scale for two charts of the same kind and unit, or null when they can't share one. A scatter chart has two, one after the other. `same` means they are versions of one chart, whatever its unit was called. */
export function sharedScale(a: AnySpec, b: AnySpec, same = false): number[] | null {
  if (a.component === "scatter_chart" && b.component === "scatter_chart") {
    const all = [...a.points, ...b.points];
    return all.length && (same || (a.x_label === b.x_label && a.y_label === b.y_label)) ? [...around(all.map((p) => p.x)), ...around(all.map((p) => p.y))] : null;
  }
  if (!same && ((a as BarChart).unit ?? "") !== ((b as BarChart).unit ?? "")) return null;
  const all = [a, b].flatMap((s) => (s.component === "box_plot" ? s.groups.flatMap((g) => [g.min, g.max]) : s.component === "candlestick" ? s.candles.flatMap((x) => [x.low, x.high])
    : s.component === "heatmap" ? s.rows.flatMap((r) => r.values.filter((v): v is number => v !== null)) : []));
  if (a.component === b.component && all.length) return a.component === "heatmap" ? [Math.min(...all), Math.max(...all)] : around(all);
  const form = (s: AnySpec) => (s.component === "bar_chart" ? "bars" : s.component === "line_chart" ? (s.look?.startsWith("stacked") ? "stacked" : s.look === "bars" ? "bars" : "lines") : null);
  if (!form(a) || form(a) !== form(b)) return null;
  const values = [a, b].flatMap((s) => (s.component === "bar_chart" ? s.bars.map((x) => x.value) : s.component === "line_chart" ? s.series.flatMap((one, k) => one.points.map((p) => stackedTo(s, k, p.x)!)) : []));
  return values.length ? [roundOut(Math.min(0, ...values)), roundOut(Math.max(0, ...values))] : null;
}
