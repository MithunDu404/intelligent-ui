import { test } from "node:test";
import assert from "node:assert/strict";
import { cellKey, checkNumbers, doubtful, numbersIn } from "../src/check-numbers.ts";
import { isSideways } from "../src/components/bar-chart-option.ts";
import heatmap from "../src/components/charts/heatmap.ts";
import pie from "../src/components/charts/pie.ts";
import scatter from "../src/components/charts/scatter.ts";
import { namedAtEnds, stackedTo, toLineOption } from "../src/components/line-chart-option.ts";
import { pressed } from "../src/components/line-press.ts";
import { distance, flight, onward, together, type Spot } from "../src/components/map-text.ts";
import { layOut } from "../src/components/timeline-layout.ts";
import { canNarrow, change, fromGrid, partLabel, partsOf, sharedScale, toGrid } from "../src/edit-spec.ts";
import { problemOf } from "../src/kinds.ts";
import { chartAsTable, copyText, otherChart, sortRows, type AnySpec } from "../src/spec-text.ts";
import { CHART_COLORS } from "../src/theme.ts";
import { finishedSoFar, validateSpec } from "../src/validate.ts";
import { NOW, readWhen, ticksFor, whenText } from "../src/when.ts";
import type { BarChart, Candlestick, Code, Heatmap, LineChart, MapView, PieChart, ScatterChart, Timeline, Treemap } from "../src/visual-spec.gen.ts";

const look = (spec: AnySpec, more = {}) => ({ c: CHART_COLORS.light, width: 700, height: 0, parts: partsOf(spec), done: true, picked: [], marked: [], doubtful: [], ...more });
const lines = (shape: LineChart["look"], data: Record<string, number[]>, xs = ["Jan", "Feb", "Mar"]): LineChart =>
  ({ component: "line_chart", title: "Sales", unit: null, look: shape, series: Object.entries(data).map(([name, ys]) => ({ name, points: ys.map((y, i) => ({ x: xs[i], y })) })) });
const bars = (values: number[]): BarChart => ({ component: "bar_chart", title: "B", unit: null, bars: values.map((value, i) => ({ label: `L${i}`, value })) });

test("stacked series are pressed, and scaled, where they are drawn", () => {
  const spec = lines("stacked_area", { A: [10, 20, 30], B: [5, 5, 5], C: [-4, -4, -4] });
  assert.deepEqual([stackedTo(spec, 1, "Jan"), stackedTo(spec, 2, "Jan")], [15, -4]);
  const px = ([x, y]: [number, number]) => [x * 200, 300 - y * 5];
  assert.equal(pressed(spec, px, 1, 200, 300 - 25 * 5), "B, Feb");
  assert.deepEqual(sharedScale(lines("stacked_bars", { A: [100], B: [-80] }), lines("stacked_bars", { A: [10], B: [1] })), [-80, 100]);
  assert.deepEqual(sharedScale(bars([90]), lines("bars", { A: [40], B: [10] })), [0, 100]);
});

test("charts of the same kind share an axis, also one that doesn't start at zero", () => {
  const candle = (low: number, high: number): Candlestick => ({ component: "candlestick", title: "T", unit: "₹", candles: [{ date: "2026-11-02", open: low, close: high, low, high }] });
  assert.deepEqual(sharedScale(candle(400, 420), candle(405, 449)), [400, 450]);
  const dots = (x: number): ScatterChart => ({ component: "scatter_chart", title: "T", x_label: "x", y_label: "y", size_label: null, points: [{ label: null, group: null, x, y: 1, size: null }, { label: null, group: null, x: 0, y: 2, size: null }] });
  assert.equal(sharedScale(dots(5), dots(50))!.length, 4);
  assert.equal(sharedScale(dots(5), { ...dots(5), x_label: "other" }), null);
});

test("numbers no chart can show are named, in the chart and in the editor", () => {
  const bad = (spec: object, why: RegExp) => assert.match(problemOf({ title: "T", unit: null, ...spec } as AnySpec) ?? "", why);
  bad({ component: "pie_chart", slices: [{ label: "A", value: 0 }, { label: "B", value: 0 }] }, /above zero/);
  bad({ component: "funnel", stages: [{ label: "A", value: -1 }] }, /below zero/);
  bad({ component: "radar_chart", axes: [1, 2, 0].map((max) => ({ label: `${max}`, max })), rows: [] }, /above zero/);
  bad({ component: "sankey", flows: [{ source: "A", target: "B", value: -1 }] }, /below zero/);
  bad({ component: "box_plot", groups: [{ label: "Delhi", min: 5, q1: 4, median: 6, q3: 7, max: 8 }] }, /Delhi/);
  bad({ component: "candlestick", candles: [{ date: "2 Nov", open: 5, close: 9, low: 4, high: 8 }] }, /2 Nov/);
  bad({ component: "treemap", items: [{ label: "A", parent: "B", value: 1 }, { label: "B", parent: "A", value: 1 }] }, /circle/);
  assert.equal(problemOf({ component: "treemap", title: "T", unit: null, items: [{ label: "A", parent: "A", value: 1 }] }), null, "one that is in itself is simply at the top");
});

test("slices that go together can be read, picked and doubted", () => {
  const spec: PieChart = { component: "pie_chart", title: "P", unit: null, slices: Array.from({ length: 12 }, (_, i) => ({ label: `S${i}`, value: i + 1 })) };
  const last = (more: object) => (pie.option(spec, look(spec, more) as never) as any).series[0].data.at(-1);
  assert.deepEqual([last({}).about[0], last({}).about.length], ["5 others", 6]);
  assert.equal(last({ picked: ["S0"] }).itemStyle.borderWidth, 2);
  assert.equal(last({ doubtful: ["S1"] }).itemStyle.borderType, "dashed");
});

test("bars below zero point down, and the picked one is outlined", () => {
  const one = (toLineOption(lines("bars", { A: [5, -5] }), CHART_COLORS.light, { width: 900, picked: ["Feb"] }) as any).series[0].data;
  assert.deepEqual([one[1].itemStyle.borderWidth, one[1].label.position, one[1].itemStyle.borderRadius, one[0].itemStyle.borderRadius], [2, "bottom", [0, 0, 3, 3], [3, 3, 0, 0]]);
  const long = lines("bars", { A: [1, 2, 3], B: [1, 2, 3] }, ["A rather long name", "Another very long name", "A third long name"]);
  assert.equal(isSideways(long, 350), true);
  assert.equal((toLineOption(long, CHART_COLORS.light, { width: 350, sideways: true }) as any).yAxis.type, "category");
  assert.equal(namedAtEnds(lines("lines", { A: [1, 9, 10], B: [1, 2] }), 900), false, "a line that stops early is named in the legend");
});

test("points in no group never mix with a group that has a name", () => {
  const spec: ScatterChart = { component: "scatter_chart", title: "S", x_label: "x", y_label: "y", size_label: null, points: [{ label: "a", group: "one", x: 1, y: 1, size: null }, { label: "b", group: null, x: 2, y: 2, size: null }] };
  const made = scatter.option(spec, look(spec) as never) as any;
  assert.deepEqual(made.legend.data, ["one"]);
  assert.equal(new Set(made.series.map((s: any) => s.id)).size, 2);
});

test("a row and a column may share a name, and two columns may too", () => {
  const spec: Heatmap = { component: "heatmap", title: "H", unit: null, columns: ["Maths", "Art"], rows: [{ label: "Maths", values: [1, 0.2] }, { label: "Art", values: [0.2, 1] }] };
  const names = partsOf(spec).map((p) => p.name);
  assert.equal(new Set(names).size, names.length);
  const without = change(spec, "leave_out", ["Art"]).spec as Heatmap;
  assert.deepEqual([without.columns, without.rows.map((r) => r.label)], [["Maths"], ["Maths"]]);
  assert.deepEqual((change({ ...spec, rows: [{ label: "x", values: [1, 2] }] }, "only", ["Art"]).spec as Heatmap).columns, ["Art"]);
  const twice = { ...spec, columns: ["Q", "Q"] };
  assert.deepEqual((heatmap.option(twice, look(twice) as never) as any).series[0].data.map((d: any) => d.part).slice(0, 2), ["Maths, Q (1)", "Maths, Q (2)"]);
});

test("two values for one date are both kept", () => {
  const spec = lines("lines", { A: [1, 2, 3], B: [4, 5, 6] }, ["Jan", "Jan", "Feb"]);
  const told = validateSpec(spec);
  assert.ok(told.ok);
  assert.deepEqual(chartAsTable(told.spec as LineChart).rows.map((r) => r[0]), ["Jan (1)", "Jan (2)", "Feb"]);
  assert.equal(validateSpec(spec).ok && (validateSpec(spec) as any).spec, told.spec, "the same one each time, or the chart would be drawn again and again");
});

test("single points can be left out, and dates are found as they are shown", () => {
  const spec = lines("lines", { A: [1, 2], B: [3, 4] });
  assert.equal((change(spec, "leave_out", ["A, Jan"]).spec as LineChart).series[0].points.length, 1);
  assert.deepEqual((change(spec, "only", ["B, Feb"]).spec as LineChart).series.map((s) => s.name), ["B"]);
  const candles: Candlestick = { component: "candlestick", title: "T", unit: null, candles: ["2026-11-02", "2026-11-03"].map((date) => ({ date, open: 1, close: 2, low: 1, high: 3 })) };
  assert.equal((change(candles, "leave_out", ["2 Nov"]).spec as Candlestick).candles.length, 1);
  assert.match(partLabel(candles, ["2026-11-02"]), /^2 Nov: 1 to 2, lowest 1, highest 3$/);
  const gauge: AnySpec = { component: "gauge", title: "G", unit: "%", value: 5, min: 0, max: 10 };
  assert.equal(canNarrow(gauge, ["x"]), false);
  assert.throws(() => change(gauge, "highlight", ["x"]), /no parts/);
});

test("words with digits in them are no numbers, and a date may have been said in words", () => {
  const tree: Treemap = { component: "treemap", title: "T", unit: null, items: [{ label: "A", parent: "Tier 1", value: 5 }] };
  assert.deepEqual([checkNumbers(tree, new Set([5]))!.total, checkNumbers(tree, new Set([5]))!.missing.size], [1, 0]);
  const time: Timeline = { component: "timeline", title: "T", events: [{ label: "Sputnik", start: "1957-10-04", end: "1958-01-04", lane: null, note: null }] };
  assert.equal(checkNumbers(time, numbersIn("Sputnik, 4 October 1957 to 4 January 1958"))!.missing.size, 0);
  assert.equal(doubtful(time, new Set([cellKey(0, 1), cellKey(0, 2)])).length, 1);
});

test("the editor takes a dial and a timeline without groups", () => {
  const gauge: AnySpec = { component: "gauge", title: "G", unit: "%", value: 5, min: 0, max: 10 };
  const grid = toGrid(gauge);
  assert.equal(grid.fixed, true);
  assert.deepEqual(fromGrid(gauge, { ...grid, rows: [["7", "0", "20"]] }), { ...gauge, value: 7, max: 20 });
  const time: Timeline = { component: "timeline", title: "T", events: [{ label: "A", start: "1900", end: null, lane: null, note: null }] };
  assert.ok(validateSpec(fromGrid(time, toGrid(time))).ok);
});

test("parts within parts become bars, each counted once", () => {
  const tree: Treemap = { component: "treemap", title: "T", unit: "GB", items: [{ label: "Media", parent: null, value: 99 }, { label: "Video", parent: "Media", value: 9 }, { label: "Photos", parent: "Media", value: 4 }] };
  assert.deepEqual((otherChart(tree) as BarChart).bars.map((b) => b.value), [9, 4]);
  assert.equal(partsOf(tree)[0].detail, "13 GB");
  const sorted = change(lines("bars", { A: [1, 9], B: [1, 1] }), "largest_first").spec as LineChart;
  assert.deepEqual(sorted.series[0].points.map((p) => p.x), ["Feb", "Jan"]);
});

test("a way over the Pacific never jumps across the map", () => {
  const legs = onward([...flight([35.7, 139.7], [21.3, -157.8]), ...flight([21.3, -157.8], [37.8, -122.4])]);
  for (let i = 1; i < legs.length; i++) assert.ok(Math.abs(legs[i][1] - legs[i - 1][1]) < 20);
  assert.ok(Math.abs(legs.at(-1)![1] - 237.6) < 1e-6);
  const seat = together([139.7, -157.8, -122.4], true);
  assert.deepEqual([139.7, -157.8, -122.4].map(seat).map(Math.round), [140, 202, 238]);
  assert.equal(together([-0.1, 77.2, 103.8], false)(-0.1), -0.1);
  assert.equal(together([-122, 0, 139], false)(-122), -122, "a map of the whole world stays as people know it");
  assert.deepEqual(onward([] as Spot[]), []);
  assert.deepEqual([distance(100, "en-IN"), distance(100, "en-US")], ["100 km", "62.1 miles"]);
  const map: MapView = { component: "map", title: "M", markers: [], route: { stops: ["A", "B"], mode: "driving" }, found: { km: 5, minutes: 9, stops: [{ name: "A", lat: 1, lon: 2, note: null }], line: [], problem: null } };
  assert.match(copyText(map), /A\t1\t2/);
});

test("a table puts dates in the order they came", () => {
  const order = (...cells: string[]) => sortRows(cells.map((c) => [c]), 0, true, false).map((i) => cells[i]);
  assert.deepEqual(order("1969-07-20", "66 million years ago", "1957-10-04", "44 BCE", ""), ["66 million years ago", "44 BCE", "1957-10-04", "1969-07-20", ""]);
  assert.deepEqual(order("₹900", "₹1,200", "₹30"), ["₹30", "₹900", "₹1,200"]);
});

test("there is no year 0, and a date is said as it was written", () => {
  assert.equal(readWhen("0"), null);
  assert.equal(readWhen("1 CE")!.at - readWhen("1 BCE")!.at, 1);
  assert.ok(ticksFor(readWhen("3 BCE")!.at, readWhen("3 CE")!.at, 8).every((t) => !/^0/.test(t.text)));
  const said = (s: string) => whenText(readWhen(s)!);
  assert.match(said("300,000 years ago"), /^300,000 years ago$|^3,00,000 years ago$/);
  assert.equal(said("66 million years ago"), "66 million years ago");
  assert.match(said("10000 BCE"), /^10,000 BCE$/);
  assert.equal(said("44 BCE"), "44 BCE");
  assert.ok(Math.abs(readWhen("10000 years ago")!.at - readWhen("9999 years ago")!.at) < 1.5);
  assert.equal(readWhen("1969-07-20T20:17+05:30")!.year, 1969);
  assert.equal(readWhen("2024-01-01 24:30"), null);
  assert.deepEqual([readWhen("March 44 BCE")!.month, readWhen("AD 500")!.year, readWhen("July 20 1969")!.day], [3, 500, 20]);
});

const wide = (text: string) => text.length * 7;
const event = (label: string, start: string, end: string | null = null, lane: string | null = null) => ({ label, start, end, lane, note: null });
test("an event stays when only its end can't be read, and one that goes on ends today", () => {
  const laid = layOut({ component: "timeline", title: "T", events: [event("War", "1939", "soonish"), event("Job", "2020", "present"), event("Back", "1990", "1980"), event("What", "whenever")] }, 800, wide);
  assert.deepEqual(laid.events.map((e) => e.name), ["War", "Back", "Job"]);
  assert.ok(laid.events[2].width > 0 && /present/.test(laid.events[2].date));
  assert.deepEqual([laid.badEnds.length, laid.badStarts.length], [2, 1]);
});

test("one date in the future doesn't crush billions of years, and nothing leaves the frame", () => {
  const laid = layOut({ component: "timeline", title: "T", events: [event("Earth", "4.5 billion years ago"), event("Dinosaurs end", "66 million years ago"), event("Writing", "3200 BCE"), event("Moon landing", "1969"), event("Goal", `${NOW + 24}`)] }, 900, wide);
  const xs = laid.events.map((e) => e.x);
  for (let i = 1; i < xs.length; i++) assert.ok(xs[i] - xs[i - 1] > 8, `${laid.events[i].name} is on top of the one before`);
  assert.ok(laid.ticks.length >= 4);
  const long = layOut({ component: "timeline", title: "T", events: [event("First", "1900", null, "A lane with a rather long name"), event("The very last thing that ever happened in this long story of ours", "2000", null, "B")] }, 620, wide);
  for (const e of long.events) for (const l of e.label) assert.ok(e.end ? e.textX - wide(l) >= -1 : e.textX + wide(l) <= 621, l);
  assert.ok(layOut({ component: "timeline", title: "T", events: [event("A", "1900", "1950")] }, 340, wide).events[0].span! > 0, "on a phone, what lasted is still a bar");
});

test("a line of code with a break in it is two lines, and its note moves with it", () => {
  const code: Code = { component: "code", title: "C", language: "python", lines: ["a = 1\nb = 2", "c = 3\r"], notes: [{ line: 2, text: "third" }] };
  const v = validateSpec(code);
  assert.ok(v.ok);
  assert.deepEqual([(v.spec as Code).lines, (v.spec as Code).notes![0].line], [["a = 1", "b = 2", "c = 3"], 3]);
});

test("what is finished of a visual is shown while the rest is written", () => {
  for (const half of [
    { component: "sankey", title: "S", unit: null, flows: [{ source: "A", target: "B", value: 1 }, { source: "B" }] },
    { component: "code", title: "C", language: "python", lines: ["a", "b"] },
    { component: "network", title: "N", directed: false, nodes: [{ name: "A", group: null, size: null, note: null }, { name: "B" }] },
  ]) assert.ok(validateSpec(finishedSoFar(half)).ok, half.component);
});
