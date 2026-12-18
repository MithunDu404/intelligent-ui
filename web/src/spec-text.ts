import { isChart, leavesOf, sheetOf, tableOfOther, type Chart } from "./kinds.ts";
import type { BarChart, FoundFile, LineChart, Table, VisualSpec, PicturePart } from "./visual-spec.gen.ts";
import { readWhen } from "./when.ts";

export type AnySpec = VisualSpec | { component: "widget"; title: string; html: string };

/** Every place along the bottom of a line chart: dates in their order, and anything else in the order its lines agree on. */
export function xsOf(spec: LineChart): string[] {
  const xs: string[] = [];
  const known = new Set<string>();
  for (const { points } of spec.series) {
    const end: string[] = [];
    let next: string | undefined;   // a new one goes before the next one its line shares with the others
    for (const x of [...new Set(points.map((p) => p.x))].reverse()) {
      if (!known.has(x)) { if (next === undefined) { end.unshift(x); continue; } xs.splice(xs.indexOf(next), 0, x); }
      next = x;
    }
    xs.push(...end);
    for (const x of xs) known.add(x);
  }
  if (spec.series.length < 2) return xs;
  if (spec.look?.endsWith("bars") && spec.series.every((s) => s.points.length === xs.length && s.points.every((p, i) => p.x === xs[i]))) return xs;   // bars can be in an order of their own
  const when = new Map(xs.map((x) => [x, readWhen(x)?.at]));
  return [...when.values()].every((t) => t !== undefined) ? xs.sort((a, b) => when.get(a)! - when.get(b)!) : xs;
}

const tiny = new Intl.NumberFormat(undefined, { maximumSignificantDigits: 4 });
const usual = new Intl.NumberFormat(undefined, { maximumFractionDigits: 6 });
export const formatNumber = (n: number) => (n && Math.abs(n) < 1e-5 ? tiny : usual).format(n === 0 ? 0 : n);
const compact = new Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 2 });
/** For printing on a chart: whole up to a million, then "1.14B". */
export const shortNumber = (n: number) => (Math.abs(n) >= 1e6 ? compact.format(n) : formatNumber(n));
export const withUnit = (n: number, unit: string | null) =>
  !unit ? formatNumber(n) : /^[₹$€£]$/.test(unit) ? `${unit}${formatNumber(n)}` : /^[%°]/.test(unit) ? `${formatNumber(n)}${unit}` : `${formatNumber(n)} ${unit}`;

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const MONTH = /^\d{4}-\d{2}$/;
const TIME = /^(\d{4}|q[1-4]( \d{4})?|(mon|tue|wed|thu|fri|sat|sun)[a-z]*|(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?( \d{2,4})?|(day|week|month|year) \d+)$/i;

const SUFFIX = / \(\d+\)$/;
const dates = new Map<string, Intl.DateTimeFormat>();   // making one takes longer than all else here
function dateFormat(day: boolean, year: boolean): Intl.DateTimeFormat {
  const key = `${day}${year}`;
  if (!dates.has(key)) dates.set(key, new Intl.DateTimeFormat("en-GB", { ...(day && { day: "numeric" }), month: "short", ...(year && { year: "numeric" }), timeZone: "UTC" }));
  return dates.get(key)!;
}
/** Dates as people write them: "1 Jan", with the year only when there is more than one. Anything else is left alone. */
export function readableLabels(labels: string[]): string[] {
  const parts = labels.map((l) => { const m = SUFFIX.exec(l); return m ? [l.slice(0, m.index), m[0]] as const : [l, ""] as const; });
  const bases = parts.map(([b]) => b);
  const days = bases.length > 0 && bases.every((l) => DAY.test(l));
  if (!days && !(bases.length > 0 && bases.every((l) => MONTH.test(l)))) return labels;
  const format = dateFormat(days, !days || new Set(bases.map((l) => l.slice(0, 4))).size > 1);
  return parts.map(([b, end], i) => { const d = new Date(b); return Number.isNaN(d.getTime()) ? labels[i] : `${format.format(d)}${end}`; });
}

/** A pie, a funnel, a tree map or a single line as bars. */
export function barsFrom(spec: AnySpec): BarChart | null {
  const bars = spec.component === "pie_chart" ? spec.slices : spec.component === "funnel" ? spec.stages : spec.component === "treemap" ? leavesOf(spec)
    : spec.component === "line_chart" && spec.series.length === 1 ? spec.series[0].points.map((p) => ({ label: p.x, value: p.y })) : null;
  return bars && "unit" in spec ? { component: "bar_chart", title: spec.title, unit: spec.unit, bars } : null;
}
export const lineFrom = (spec: BarChart): LineChart =>
  ({ component: "line_chart", title: spec.title, unit: spec.unit, series: [{ name: spec.title, points: spec.bars.map((b) => ({ x: b.label, y: b.value })) }] });

const MOST_SIDE_BY_SIDE = 24;   // bars
/** The same numbers as another kind of chart, where that reads well: one line as bars, bars over time as a line, a pie as bars. */
export function otherChart(spec: Chart): Chart | null {
  if (spec.component === "treemap" && leavesOf(spec).length > MOST_SIDE_BY_SIDE) return null;
  if (spec.component === "bar_chart") {
    return spec.bars.length < 3 || !spec.bars.every((b) => DAY.test(b.label) || MONTH.test(b.label) || TIME.test(b.label.trim())) ? null : lineFrom(spec);
  }
  if (spec.component !== "line_chart") return barsFrom(spec);
  const look = spec.look ?? "lines";
  const count = spec.series.reduce((n, s) => n + s.points.length, 0);
  if (look === "stacked_bars") return { ...spec, look: "bars" };
  if (look === "bars") return spec.series.length > 1 ? { ...spec, look: "stacked_bars" } : null;
  if (look !== "lines") return { ...spec, look: "lines" };
  if (count > MOST_SIDE_BY_SIDE) return null;
  if (spec.series.length > 1) return spec.series.length < 5 ? { ...spec, look: "bars" } : null;
  return barsFrom(spec);
}

export function chartAsTable(spec: Chart, format: (n: number) => string = formatNumber): Table {
  if (spec.component !== "bar_chart" && spec.component !== "line_chart") return tableOfOther(spec, format);
  if (spec.component === "bar_chart") {
    return {
      component: "table", title: spec.title,
      columns: [{ key: "label", label: "Name" }, { key: "value", label: spec.unit ?? "Value" }],
      rows: spec.bars.map((b) => [b.label, format(b.value)]),
    };
  }
  const xs = xsOf(spec);
  return {
    component: "table", title: spec.title,
    columns: [{ key: "x", label: xs.every((x) => DAY.test(x) || MONTH.test(x)) ? "Date" : "Name" }, ...spec.series.map((s, i) => ({ key: `s${i}`, label: s.name }))],
    rows: xs.map((x) => [x, ...spec.series.map((s) => {
      const p = s.points.find((q) => q.x === x);
      return p ? format(p.y) : "";
    })]),
  };
}

const SCALES: [RegExp, number][] = [
  [/^(k|thousands?|हज़ार|हजार)$/i, 1e3], [/^(l|lakhs?|lacs?|लाख)$/i, 1e5], [/^(m|mn|millions?)$/i, 1e6],
  [/^(cr|crores?|करोड़|करोड)$/i, 1e7], [/^(b|bn|billions?)$/i, 1e9], [/^(t|tn|trillions?)$/i, 1e12],
];
export const scaleOf = (word?: string) => (word && SCALES.find(([re]) => re.test(word))?.[1]) || 1;
export const asciiNumber = (s: string) => s
  .replace(/−/g, "-")
  .replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x966))
  .replace(/[০-৯]/g, (d) => String(d.charCodeAt(0) - 0x9e6));

const NUMERIC = /^[\s(+\-]*(rs\.?|₹|\$|€|£)?\s*[+\-]*[.,]?\d[\d.,]*\s*(%|k|m|bn|gb|mb|cr|lakh)?[\s)/a-z\u0900-\u09ff]*$/i;
export const isNumericColumn = (rows: string[][], column: number) =>
  rows.length > 0 && rows.every((r) => !r[column] || NUMERIC.test(asciiNumber(r[column]))) && rows.some((r) => r[column]);

const CELL = /^\s*([+\-(]?)\s*(rs\.?|[₹$€£])?\s*([+\-]?)\s*([\d,]*\.?\d+)\s*([a-z\u0900-\u09ff]+)?([\s%°)/a-z\u0900-\u09ff]*)$/i;
/** The number in a table cell such as "₹1,299", "(4.5%)" or "2 lakh", for sorting. */
export function cellNumber(cell: string): number | null {
  const m = CELL.exec(asciiNumber(cell));
  if (!m) return null;
  const scale = scaleOf(m[5]);
  const n = Number(m[4].replace(/,/g, "")) * scale;
  const val = scale > 1 ? Number(n.toPrecision(12)) : n;
  return m[1] === "-" || m[1] === "(" || m[3] === "-" ? -val : val;
}
/** What a table cell counts: "₹" for "Rs 299", "GB a day" for "2 GB a day", "" for a bare number. */
export function cellUnit(cell: string): string {
  const m = CELL.exec(asciiNumber(cell));
  if (!m) return "";
  if (m[2]) return /^rs/i.test(m[2]) ? "₹" : m[2];
  return `${scaleOf(m[5]) > 1 ? "" : m[5] ?? ""}${m[6] ?? ""}`.replace(/\)/g, "").trim();
}

/** Names that tell same-named things apart: "Delhi (1)" and "Delhi (2)". */
export function uniqueNames(names: string[]): string[] {
  const seen = new Map<string, number>();
  return names.map((n, i) => {
    if (names.indexOf(n) === i && names.lastIndexOf(n) === i) return n;
    seen.set(n, (seen.get(n) ?? 0) + 1);
    return `${n} (${seen.get(n)})`;
  });
}

/** Row numbers in the order a column puts them, with dates in the order they came. Blank cells go last either way. */
export function sortRows(rows: string[][], column: number, numeric: boolean, down: boolean): number[] {
  const of = (i: number) => rows[i][column]?.trim() ?? "";
  const dates = new Map(rows.map((_, i) => of(i)).filter(Boolean).map((cell) => [cell, readWhen(cell)?.at]));
  const dated = [...dates.values()].every((at) => at !== undefined);
  return rows.map((_, i) => i).sort((a, b) => {
    const [x, y] = [of(a), of(b)];
    if (!x || !y) return x ? -1 : y ? 1 : a - b;
    const by = dated ? dates.get(x)! - dates.get(y)! : numeric ? (cellNumber(x) ?? 0) - (cellNumber(y) ?? 0) : x.localeCompare(y, undefined, { numeric: true });
    return (down ? -by : by) || a - b;
  });
}

const rowsText = (rows: (string | number | null | undefined)[][]) => rows.map((r) => r.map((cell) => String(cell ?? "").replace(/\s+/g, " ")).join("\t")).join("\n");
const tsv = (t: Table) => rowsText([t.columns.map((c) => c.label), ...t.rows]);
/** Where a found file is and who made it, which the free licences ask for. */
const credit = (file: FoundFile | null | undefined) => file && [file.page, [file.author, file.licence].filter(Boolean).join(", ")].filter(Boolean).join(" ");

const named = (parts: Pick<PicturePart, "name" | "note">[]) => parts.filter((p) => p.name).map((p) => (p.note ? `${p.name}: ${p.note}` : p.name!));

/** What Copy puts on the clipboard: something to paste into a sheet, a document or an editor. */
export function copyText(spec: AnySpec): string {
  if (isChart(spec)) {
    const sheet = sheetOf(spec);
    return sheet ? tsv({ component: "table", title: spec.title, columns: sheet.columns.map((label) => ({ key: label, label })), rows: sheet.rows }) : tsv(chartAsTable(spec, String));
  }
  switch (spec.component) {
    case "table": return tsv(spec);
    case "diagram": return spec.mermaid;
    case "math": return spec.latex;
    case "plot": return spec.curves.map((c) => [c.label && `${c.label}:`, c.formula, c.formula_y && `, ${c.formula_y}`].filter(Boolean).join(" ")).join("\n");
    case "geometry": return [...spec.points.map((p) => `${p.name} (${p.x}, ${p.y})`), ...(spec.note ? [spec.note] : [])].join("\n");
    case "drawing": return [spec.title, ...named(spec.parts)].join("\n");
    case "animation": return [spec.title, ...spec.steps.map((s, i) => `${i + 1}. ${s.caption}`)].join("\n");
    case "map": return rowsText([["Name", "Latitude", "Longitude"], ...[...spec.markers, ...(spec.found?.stops ?? [])].map((m) => [m.name, m.lat, m.lon])]);
    case "code": return spec.lines.join("\n");
    case "photos": return [spec.title, ...spec.photos.map((p, i) => [p.caption, credit(spec.found?.files[i])].filter(Boolean).join(" "))].join("\n");
    case "video": return [spec.title, spec.caption, credit(spec.found?.files[0])].filter(Boolean).join("\n");
    case "sound": return [spec.title, spec.caption, !spec.tones?.length && credit(spec.found?.files[0]), ...(spec.tones ?? []).map((t) => `${t.note ?? (t.hz ? `${t.hz} Hz` : "Noise")}, from ${t.start} s for ${t.seconds} s`)].filter(Boolean).join("\n");
    case "network": return rowsText([["From", "To", "Link"], ...spec.links.map((l) => [l.source, l.target, l.label]), ...spec.nodes.filter((n) => !spec.links.some((l) => l.source === n.name || l.target === n.name)).map((n) => [n.name, "", ""])]);
    case "scene3d": return [spec.title, spec.alt, ...named(spec.solids)].join("\n");
    case "globe": return rowsText([["Name", "Code", "Latitude", "Longitude", spec.unit ?? "Value", "Note"], ...spec.places.map((p) => [p.name, "", p.lat, p.lon, p.value, p.note]), ...spec.countries.map((c) => [c.name, c.code, "", "", c.value, c.note]),
      ...spec.arcs.map((a) => [`${a.source} → ${a.target}`, "", "", "", "", a.label])]);
    case "molecule": return [spec.title, spec.caption, spec.found?.name, spec.found?.formula, spec.found?.systematic, ...(spec.found?.parts ?? []).map((p) => `${p.name}: ${p.note}`), spec.found?.page].filter(Boolean).join("\n");
    case "score": return spec.abc;
    case "widget": return spec.html;
  }
}

/** The same cells as a .csv file, with the mark Excel needs to read Hindi. */
export const csvText = (spec: AnySpec) => "\ufeff" + copyText(spec).split("\n")
  .map((line) => line.split("\t").map((c) => (/[",\r\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(",")).join("\r\n");
