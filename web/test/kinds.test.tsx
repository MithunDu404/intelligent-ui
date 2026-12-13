import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { KINDS } from "../src/agent.ts";
import { languageOf, splitCode } from "../src/CodeBlock.tsx";
import { checkNumbers } from "../src/check-numbers.ts";
import box from "../src/components/charts/box.ts";
import candles from "../src/components/charts/candles.ts";
import type { Drawing } from "../src/components/charts/drawing.ts";
import funnel from "../src/components/charts/funnel.ts";
import gauge from "../src/components/charts/gauge.ts";
import heatmap from "../src/components/charts/heatmap.ts";
import pie from "../src/components/charts/pie.ts";
import radar from "../src/components/charts/radar.ts";
import sankey from "../src/components/charts/sankey.ts";
import scatter from "../src/components/charts/scatter.ts";
import treemap from "../src/components/charts/treemap.ts";
import { toLineOption } from "../src/components/line-chart-option.ts";
import { flight, minutes } from "../src/components/map-text.ts";
import { canEdit, change, fromGrid, partsOf, toGrid } from "../src/edit-spec.ts";
import { colourer } from "../src/highlight.ts";
import { COMPONENT_META } from "../src/icons.tsx";
import { CannotDraw, isChart, type Chart } from "../src/kinds.ts";
import { chartAsTable, copyText, type AnySpec } from "../src/spec-text.ts";
import { CHART_COLORS } from "../src/theme.ts";
import { validateSpec } from "../src/validate.ts";
import type { LineChart, MapView, PieChart, Sankey, Treemap } from "../src/visual-spec.gen.ts";

const pieSpec: PieChart = { component: "pie_chart", title: "Salary", unit: "₹", slices: [{ label: "Rent", value: 18000 }, { label: "Food", value: 6000 }] };
const flows: Sankey = { component: "sankey", title: "Power", unit: "units", flows: [{ source: "Solar", target: "Home", value: 3 }, { source: "Grid", target: "Home", value: 5 }, { source: "Home", target: "Lights", value: 8 }] };
const disk: Treemap = { component: "treemap", title: "Disk", unit: "GB", items: [{ label: "Media", parent: null, value: null }, { label: "Video", parent: "Media", value: 9 }, { label: "Photos", parent: "Media", value: 4 }, { label: "System", parent: null, value: 6 }] };
const SAMPLES: Record<string, [Chart, Drawing<never>]> = {
  pie_chart: [pieSpec, pie as Drawing<never>],
  funnel: [{ component: "funnel", title: "Orders", unit: null, stages: [{ label: "Seen", value: 90 }, { label: "Paid", value: 30 }] }, funnel as Drawing<never>],
  gauge: [{ component: "gauge", title: "Goal", unit: "%", value: 62, min: 0, max: 100 }, gauge as Drawing<never>],
  scatter_chart: [{ component: "scatter_chart", title: "Study", x_label: "Hours", y_label: "Marks", size_label: null, points: [{ label: "Asha", group: null, x: 4, y: 52, size: null }, { label: null, group: null, x: 7, y: 61, size: null }] }, scatter as Drawing<never>],
  heatmap: [{ component: "heatmap", title: "Visits", unit: null, columns: ["Noon", "Night"], rows: [{ label: "Mon", values: [3, null] }, { label: "Tue", values: [5, 1] }] }, heatmap as Drawing<never>],
  radar_chart: [{ component: "radar_chart", title: "Phones", unit: null, axes: ["Camera", "Battery", "Price"].map((label) => ({ label, max: 10 })), rows: [{ label: "A", values: [9, 4, 6] }, { label: "B", values: [5, 8, 7] }] }, radar as Drawing<never>],
  sankey: [flows, sankey as Drawing<never>],
  treemap: [disk, treemap as Drawing<never>],
  box_plot: [{ component: "box_plot", title: "Delivery", unit: "min", groups: [{ label: "Delhi", min: 18, q1: 27, median: 34, q3: 43, max: 62 }] }, box as Drawing<never>],
  candlestick: [{ component: "candlestick", title: "Share", unit: "₹", candles: [{ date: "2026-11-02", open: 410, high: 422, low: 405, close: 418 }] }, candles as Drawing<never>],
};
const look = (spec: AnySpec, more = {}) => ({ c: CHART_COLORS.light, width: 700, parts: partsOf(spec), done: true, picked: [], marked: [], doubtful: [], ...more });
const draw = (name: string, more = {}) => SAMPLES[name][1].option(SAMPLES[name][0] as never, look(SAMPLES[name][0], more)) as any;
const schema = JSON.parse(readFileSync(new URL("../src/visual_spec.schema.json", import.meta.url), "utf8"));
const ALL: string[] = schema.anyOf.map((r: { $ref: string }) => schema.$defs[r.$ref.split("/").at(-1)!].properties.component.const);

test("every kind in the schema can be asked for and named", () => {
  for (const kind of ALL) {
    assert.ok(kind in KINDS, `the AI is not told about ${kind}`);
    assert.ok(COMPONENT_META[kind]?.label, `${kind} has no name`);
  }
  assert.deepEqual(Object.keys(SAMPLES).sort(), ALL.filter((k) => !["bar_chart", "line_chart", "table", "diagram", "map", "math", "code", "timeline", "plot", "geometry", "drawing", "animation", "photos", "video", "sound", "network", "scene3d", "globe", "molecule", "score"].includes(k)).sort());
});

test("each new chart is valid, draws, and becomes a table", () => {
  for (const [name, [spec]] of Object.entries(SAMPLES)) {
    assert.ok(validateSpec(spec).ok, name);
    assert.ok(isChart(spec));
    assert.ok(draw(name).series.length, name);
    const table = chartAsTable(spec);
    assert.ok(table.rows.length && table.rows.every((r) => r.length === table.columns.length), name);
    assert.ok(validateSpec(table).ok, `${name} as a table`);
    assert.ok(copyText(spec).length > 10, name);
    assert.ok(checkNumbers(spec, new Set())!.total > 0, `${name}: its numbers are not checked`);
  }
});

test("what is typed into the data goes back exactly", () => {
  for (const [name, [spec]] of Object.entries(SAMPLES)) {
    if (!canEdit(spec)) { assert.equal(name, "gauge"); continue; }
    assert.deepEqual(fromGrid(spec, toGrid(spec)), spec, name);
  }
});

test("a shape knows its part, and a picked one is outlined", () => {
  for (const [name, [spec]] of Object.entries(SAMPLES)) {
    const known = new Set(partsOf(spec).map((p) => p.name));
    const flat = (items: any[]): any[] => items.flatMap((d) => [d, ...flat(d.children ?? [])]);
    const shapes = flat(draw(name).series.flatMap((s: any) => [...s.data, ...(s.links ?? [])]));
    for (const s of shapes) if (name !== "gauge") assert.ok(known.has(s.part), `${name}: ${s.part}`);
  }
  assert.equal(draw("pie_chart", { picked: ["Food"] }).series[0].data[1].itemStyle.borderWidth, 2);
  assert.equal(draw("pie_chart", { doubtful: ["Food"] }).series[0].data[1].itemStyle.borderType, "dashed");
});

test("a chart that can't be right says so instead of drawing something wrong", () => {
  const bad = (name: string, spec: object) => assert.throws(() => SAMPLES[name][1].option(spec as never, look(spec as AnySpec)), CannotDraw);
  bad("pie_chart", { ...pieSpec, slices: [{ label: "A", value: 5 }, { label: "B", value: -1 }] });
  bad("sankey", { ...flows, flows: [{ source: "A", target: "B", value: 1 }, { source: "B", target: "A", value: 1 }] });
  bad("gauge", { component: "gauge", title: "T", unit: null, value: 1, min: 5, max: 5 });
  bad("treemap", { ...disk, items: [{ label: "Top", parent: null, value: null }, { label: "A", parent: "Top", value: null }, { label: "B", parent: "A", value: null }, { label: "A", parent: "B", value: 1 }] });
});

test("a pie puts its small slices together, and never loses any of the total", () => {
  const spec = { ...pieSpec, slices: Array.from({ length: 12 }, (_, i) => ({ label: `S${i}`, value: i + 1 })) };
  const { data } = (pie.option(spec, look(spec) as never) as any).series[0];
  assert.equal(data.length, 8);
  assert.equal(data.reduce((n: number, d: any) => n + d.value, 0), 78);
  assert.equal(data.at(-1).name, "5 others");
});

test("taking away a place, a branch or a column takes what belongs to it", () => {
  assert.deepEqual((change(flows, "leave_out", ["Solar"]).spec as Sankey).flows.map((f) => f.source), ["Grid", "Home"]);
  assert.deepEqual((change(disk, "leave_out", ["Media"]).spec as Treemap).items.map((x) => x.label), ["System"]);
  assert.deepEqual((change(disk, "only", ["Media"]).spec as Treemap).items.map((x) => x.label), ["Media", "Video", "Photos"]);
  const heat = change(SAMPLES.heatmap[0], "only", ["Night"]).spec as any;
  assert.deepEqual([heat.columns, heat.rows[1].values], [["Night"], [1]]);
  assert.throws(() => change(SAMPLES.radar_chart[0], "leave_out", ["Price"]), /nothing to show/);
});

test("numbers change form both ways", () => {
  const bars = change(pieSpec, "as_bars").spec;
  assert.equal(bars.component, "bar_chart");
  assert.deepEqual(change(bars, "as_pie").spec, pieSpec);
  const two: LineChart = { component: "line_chart", title: "Sales", unit: null, series: ["A", "B"].map((name) => ({ name, points: [{ x: "Jan", y: 1 }, { x: "Feb", y: 2 }] })) };
  assert.equal((change(two, "as_bars").spec as LineChart).look, "bars");
  assert.equal((change(change(two, "as_bars").spec, "as_stacked").spec as LineChart).look, "stacked_bars");
  assert.equal((change(two, "as_stacked").spec as LineChart).look, "stacked_area");
  assert.throws(() => change(two, "as_pie"), /several series/);
  const stacked = toLineOption({ ...two, look: "stacked_bars" }, CHART_COLORS.light, { width: 700 }) as any;
  assert.deepEqual(stacked.series.map((s: any) => [s.type, s.stack]), [["bar", "all"], ["bar", "all"]]);
});

test("visuals saved before the new fields existed still open", () => {
  const old: unknown[] = [
    { component: "line_chart", title: "T", unit: null, series: [{ name: "A", points: [{ x: "Jan", y: 1 }] }] },
    { component: "map", title: "T", markers: [{ name: "Kolkata", lat: 22.5, lon: 88.3 }] },
  ];
  for (const spec of old) assert.ok(validateSpec(spec).ok);
  assert.ok(validateSpec({ ...(old[1] as MapView), lines: null, areas: null, route: { stops: ["A", "B"], mode: "driving" }, found: { km: 1, minutes: 2, stops: [], line: [[1, 2]], problem: null } }).ok);
});

test("a reply is split into words and code, also while it is being written", () => {
  assert.deepEqual(splitCode("Hi\n```py\na = 1\n\nb = 2\n```\nBye"), ["Hi", { mark: "py", code: "a = 1\n\nb = 2" }, "Bye"]);
  assert.deepEqual(splitCode("Hi\n```js\nlet a"), ["Hi", { mark: "js", code: "let a" }]);
  assert.deepEqual(splitCode("````md\n```\ninner\n```\n````"), [{ mark: "md", code: "```\ninner\n```" }]);
  assert.deepEqual(splitCode("Use `x` and ```y``` here"), ["Use `x` and ```y``` here"]);
  assert.deepEqual(["py", "C++", "SH", "nonsense", ""].map(languageOf), ["python", "cpp", "bash", "text", "text"]);
});

test("colouring keeps every letter, and shows tags as text", async () => {
  const code = 'def f(a):\n    return "<b>hi</b>"  # ok';
  const lines = (await colourer("python"))!(code);
  assert.equal(lines.map((l) => l.map((p) => p.text).join("")).join("\n"), code);
  assert.ok(lines.flat().some((p) => p.color === "var(--code-token-keyword)"));
  assert.equal(await colourer("text"), null);
  const every = Object.keys(schema.$defs.Code.properties.language.enum).map((i) => schema.$defs.Code.properties.language.enum[i]);
  for (const l of every) if (l !== "text") assert.ok(await colourer(l), `${l} has no colours`);
});

test("a flight follows the globe, also over the date line", () => {
  const over = flight([35.7, 139.7], [37.8, -122.4]);
  assert.ok(Math.max(...over.map(([lat]) => lat)) > 45, "it bends north");
  assert.ok(over.every(([, lon], i) => i === 0 || Math.abs(lon - over[i - 1][1]) < 20), "it never jumps across the map");
  assert.deepEqual(flight([1, 1], [1, 1]), [[1, 1], [1, 1]]);
  assert.deepEqual([0.4, 12, 80, 120, 7440].map(minutes), ["1 minute", "12 minutes", "1 hour 20 minutes", "2 hours", "5 days 4 hours"]);
});
