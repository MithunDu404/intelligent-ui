import { problemOf } from "./kinds.ts";
import { cellNumber, type AnySpec } from "./spec-text.ts";
import type { LineChart } from "./visual-spec.gen.ts";
import { validateSpec } from "./validate.ts";
import { readWhen } from "./when.ts";

/** A visual as the agent writes it itself, without the visual writer: plain rows of text. */
export interface Rows { title: string; unit?: string; look?: string; columns: string[]; rows: string[][] }

export const LOOKS: NonNullable<LineChart["look"]>[] = ["lines", "area", "stacked_area", "bars", "stacked_bars"];
/** What the columns of each kind are, in order. "?" may be empty, "#" is a number. */
const COLUMNS: Record<string, [list: string, ...keys: string[]]> = {
  bar_chart: ["bars", "label", "value#"],
  pie_chart: ["slices", "label", "value#"],
  funnel: ["stages", "label", "value#"],
  scatter_chart: ["points", "label?", "group?", "x#", "y#", "size#?"],
  sankey: ["flows", "source", "target", "value#"],
  treemap: ["items", "label", "parent?", "value#?"],
  box_plot: ["groups", "label", "min#", "q1#", "median#", "q3#", "max#"],
  candlestick: ["candles", "date", "open#", "high#", "low#", "close#"],
  timeline: ["events", "label", "start", "end?", "lane?", "note?"],
};
/** The same, in words for the model. */
export const ROW_GUIDE: Record<string, string> = {
  "bar_chart, pie_chart, funnel": "name, value",
  line_chart: "x (a date as YYYY-MM-DD or YYYY-MM, or a category), then one column for each series, headed by its name",
  table: "whatever it compares",
  heatmap: "name, then one column for each thing it is paired with",
  scatter_chart: "name, group, x, y, size, where x, y and size are headed by what they measure; group and size may be empty",
  sankey: "from, to, value",
  treemap: "name, what it is part of, value; only what nothing else is part of has a value",
  box_plot: "name, lowest, lower quarter, middle, upper quarter, highest",
  candlestick: "date, open, high, low, close",
  timeline: "event in under 40 letters, start, end, group, note of one short sentence. Dates are 1947, 1969-07, 1969-07-20 20:17 or -44 for 44 BCE; end is empty for a moment and present when it goes on; group only to set things side by side",
};
export const takesRows = (kind: string) => kind === "line_chart" || kind === "table" || kind === "heatmap" || Object.hasOwn(COLUMNS, kind);

/** The visual these rows make, or null when they don't make a right one. `growing` leaves out what is not whole yet. */
export function fromRows(kind: string, { title, unit: counts, look, columns, rows }: Rows, growing = false): AnySpec | null {
  if (!takesRows(kind) || (columns.length < 2 && kind !== "table") || (columns.length < 4 && kind === "scatter_chart")) return null;
  const unit = counts?.trim() || null;
  const whole = rows.filter((r) => r.some((c) => c.trim()));
  const named = { component: kind, title };
  let wrong = false;
  const number = (cell: string | undefined): number | null => {
    const n = cell?.trim() ? cellNumber(cell) : null;
    if (n === null && cell?.trim()) wrong = true;
    return n;
  };
  const build = (): unknown => {
    if (kind === "table") {
      if (whole.some((r) => r.length !== columns.length)) wrong = true;
      return { ...named, columns: columns.map((label, i) => ({ key: `c${i}`, label })), rows: whole.filter((r) => r.length === columns.length) };
    }
    if (kind === "line_chart") {
      if (look && !LOOKS.includes(look as never)) wrong = true;
      if (whole.some((r) => !r[0].trim()) || columns.some((_, j) => j > 0 && whole.every((r) => !r[j]?.trim()))) wrong = true;
      return { ...named, unit, look: look || "lines", series: columns.slice(1).map((name, j) => ({ name, points: whole.flatMap((r) => { const y = number(r[j + 1]); return y === null ? [] : [{ x: r[0].trim(), y }]; }) })) };
    }
    if (kind === "heatmap") return { ...named, unit, columns: columns.slice(1), rows: whole.map(([label, ...cells]) => ({ label, values: columns.slice(1).map((_, j) => number(cells[j])) })) };
    const [list, ...fields] = COLUMNS[kind];
    const made = whole.map((r) => {
      if (r.length > fields.length) wrong = true;
      return Object.fromEntries(fields.map((field, j) => {
        const cell = r[j]?.trim() || null;
        const value = field.includes("#") ? number(r[j]) : cell;
        if (value === null && !field.endsWith("?")) wrong = true;
        return [field.replace(/[#?]/g, ""), value];
      }));
    }).filter((o) => !growing || fields.every((f) => f.endsWith("?") || o[f.replace(/[#?]/g, "")] !== null));
    if (kind === "timeline" && made.some((e) => !readWhen(e.start as string) || (e.end && e.end !== "present" && !readWhen(e.end as string)))) wrong = true;
    if (kind === "scatter_chart") return { ...named, x_label: columns[2], y_label: columns[3], size_label: made.some((p) => p.size !== null) ? columns[4] ?? null : null, points: made };
    return { ...named, ...(kind !== "timeline" && { unit }), [list]: made };
  };
  const valid = validateSpec(build());
  if (!valid.ok || !whole.length || (!growing && (wrong || problemOf(valid.spec) !== null))) return null;
  return valid.spec;
}

/** The rows as plain text, for the visual writer and for drawing the visual again. */
export const asText = ({ unit, columns, rows }: Rows) => [`${columns.join("\t")}${unit ? `   (unit: ${unit})` : ""}`, ...rows.map((r) => r.join("\t"))].join("\n");

/** Reads JSON that is still being written: everything in it that is whole. */
export function soFar(json: string): Record<string, unknown> {
  const open: string[] = [];
  let quoted = false;
  let cut = 0;
  let shut = "";
  for (let i = 0; i < json.length; i++) {
    const ch = json[i];
    if (quoted) { if (ch === "\\") i++; else if (ch === '"') quoted = false; continue; }
    if (ch === '"') quoted = true;
    else if (ch === "{" || ch === "[") open.push(ch === "{" ? "}" : "]");
    else if (ch === "}" || ch === "]") open.pop();
    if (ch === "}" || ch === "]" || ch === ",") { cut = ch === "," ? i : i + 1; shut = [...open].reverse().join(""); }
  }
  return cut ? JSON.parse(json.slice(0, cut) + shut) as Record<string, unknown> : {};
}

const texts = (list: unknown): string[] => (Array.isArray(list) ? list.map((c) => (c === null ? "" : String(c))) : []);
/** The rows in what the model wrote, where it wrote any. */
export function rowsIn(args: Record<string, unknown>): Rows | null {
  if (!Array.isArray(args.rows) || !Array.isArray(args.columns) || !args.rows.length) return null;
  return { title: String(args.title ?? ""), unit: args.unit ? String(args.unit) : undefined, look: args.look ? String(args.look) : undefined, columns: texts(args.columns), rows: args.rows.map(texts) };
}
