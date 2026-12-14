import { test } from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import { shownSpec } from "../src/Figure.tsx";
import { PickBar } from "../src/PickBar.tsx";
import { toOption } from "../src/components/bar-chart-option.ts";
import sankey from "../src/components/charts/sankey.ts";
import treemap from "../src/components/charts/treemap.ts";
import TableView from "../src/components/TableView.tsx";
import { badCell, canNarrow, change, fromGrid, partsOf, rowNeedsValue, toGrid } from "../src/edit-spec.ts";
import { leavesOf } from "../src/kinds.ts";
import { PickContext } from "../src/pick.ts";
import { titleFit } from "../src/save-image.ts";
import { cellNumber, copyText, formatNumber, isNumericColumn, readableLabels, type AnySpec } from "../src/spec-text.ts";
import { CHART_COLORS } from "../src/theme.ts";
import { validateSpec } from "../src/validate.ts";
import type { LineChart, RadarChart, Sankey, Table, Treemap } from "../src/visual-spec.gen.ts";

const look = (spec: AnySpec) => ({ c: CHART_COLORS.light, width: 600, height: 0, parts: partsOf(spec), done: true, picked: [], marked: [], doubtful: [] });

test("1. cyclic sankey flows do not recurse endlessly while streaming", () => {
  const cycle: Sankey = { component: "sankey", title: "Loop", unit: null, flows: [{ source: "A", target: "B", value: 1 }, { source: "B", target: "A", value: 1 }] };
  assert.ok(sankey.least!(cycle) > 0);
  assert.ok((sankey.option(cycle, { ...look(cycle), done: false }) as any).series[0].links.length === 2);
});

test("2. shownSpec uses validated spec for repeated x labels and keeps widgets working", () => {
  const raw: LineChart = { component: "line_chart", title: "S", unit: null, series: [{ name: "a", points: [{ x: "Jan", y: 1 }, { x: "Jan", y: 2 }] }] };
  const valid = validateSpec(raw);
  assert.ok(valid.ok);
  const shown = shownSpec(valid.spec, raw, "own", null);
  assert.match(copyText(shown), /Jan \(1\)\t1\nJan \(2\)\t2/);
  const widget: AnySpec = { component: "widget", title: "W", html: "<p>hi</p>" };
  assert.equal(shownSpec(null, widget, "own", null), widget);
});

test("3. shownSpec shares TableView numeric column detection", () => {
  const table: Table = { component: "table", title: "T", columns: [{ key: "a", label: "Plan" }, { key: "b", label: "Val" }], rows: [["Item-10", "1"], ["Item-2", "2"]] };
  assert.equal(isNumericColumn(table.rows, 0), false);
  const sorted = shownSpec(table, table, "table", { column: 0, down: false }) as Table;
  assert.deepEqual(sorted.rows.map((r) => r[0]), ["Item-2", "Item-10"]);
});

test("4. cellNumber handles plural scales and ignores partial numbers", () => {
  assert.deepEqual(["2 lakhs", "3 lac", "1.5 crores", "2 millions", "Item-5"].map(cellNumber), [200000, 300000, 15000000, 2000000, null]);
});

test("5. sorted multi-series bar line_chart keeps value order on date labels", () => {
  const spec: LineChart = {
    component: "line_chart", title: "Years", unit: null, look: "bars",
    series: [{ name: "A", points: [{ x: "2024", y: 10 }, { x: "2025", y: 50 }] }, { name: "B", points: [{ x: "2024", y: 5 }, { x: "2025", y: 20 }] }],
  };
  const largest = change(spec, "largest_first").spec as LineChart;
  assert.match(copyText(largest), /^Name\tA\tB\n2025\t50\t20\n2024\t10\t5/);
});

test("6. keepWhere drops empty series and rowNeedsValue catches valueless line rows", () => {
  const spec: LineChart = {
    component: "line_chart", title: "S", unit: null,
    series: [{ name: "A", points: [{ x: "Jan", y: 1 }] }, { name: "B", points: [{ x: "Jan", y: 2 }, { x: "Feb", y: 3 }] }],
  };
  const kept = change(spec, "only", ["Feb"]).spec as LineChart;
  assert.deepEqual(kept.series.map((s) => s.name), ["B"]);
  assert.equal(rowNeedsValue(spec, ["Mar", "", ""]), true);
  assert.equal(rowNeedsValue(spec, ["Mar", "", "4"]), false);
});

test("7. readableLabels formats toldApart ISO dates with numeric suffix", () => {
  assert.deepEqual(readableLabels(["2026-01-01 (1)", "2026-01-01 (2)", "2026-02-24"]), ["1 Jan (1)", "1 Jan (2)", "24 Feb"]);
});

test("8. titleFit squeezes long title and unit to fit within width", () => {
  const fit = titleFit(400, 500, 30);
  assert.ok(fit.titleMax + 10 + fit.unitMax <= 400);
  assert.equal(fit.unitMax, 30);
  assert.equal(fit.unitX, fit.titleMax + 10);
});

test("9. sideways negative bar chart leaves margin for value labels", () => {
  const opt = toOption({ component: "bar_chart", title: "B", unit: null, bars: [{ label: "Loss", value: -50000 }, { label: "Gain", value: 100 }] }, CHART_COLORS.light, { sideways: true, width: 400 }) as any;
  assert.ok(opt.yAxis.axisLabel.margin >= 50);
});

test("10. typedNumber and numeric columns accept U+2212 minus and Devanagari/Bengali digits", () => {
  const spec: LineChart = { component: "line_chart", title: "S", unit: null, series: [{ name: "A", points: [{ x: "Jan", y: 1 }] }] };
  const grid = toGrid(spec);
  assert.equal(badCell(grid, "−१२.५", 1), false);
  assert.equal(badCell(grid, "−১২৩", 1), false);
  assert.equal((fromGrid(spec, { ...grid, rows: [["Jan", "−१२.५"], ["Feb", "−১২৩"]] }) as LineChart).series[0].points.map((p) => p.y).join(), "-12.5,-123");
  assert.equal(isNumericColumn([["₹−५०"], ["−১২,৩৪৫"]], 0), true);
});

test("11. formatNumber shows significant digits for very small non-zero numbers", () => {
  assert.notEqual(formatNumber(1.23e-8), "0");
  assert.match(formatNumber(1.23e-8), /123/);
  assert.equal(formatNumber(-0), "0");
});

test("12. duplicate treemap parent labels attach children to first item only", () => {
  const spec: Treemap = {
    component: "treemap", title: "T", unit: null,
    items: [{ label: "Group", parent: null, value: null }, { label: "Group", parent: null, value: 5 }, { label: "Child", parent: "Group", value: 3 }],
  };
  const data = (treemap.option(spec, look(spec) as never) as any).series[0].data;
  assert.deepEqual(data.map((d: any) => [d.part, d.children?.length ?? 0, d.value]), [["Group (1)", 1, undefined], ["Group (2)", 0, 5]]);
  assert.deepEqual(leavesOf(spec), [{ label: "Group", value: 5 }, { label: "Child", value: 3 }]);
  assert.deepEqual((change(spec, "leave_out", ["Group (1)"]).spec as Treemap).items.map((x) => x.label), ["Group"]);
  assert.deepEqual((change(spec, "only", ["Group (2)"]).spec as Treemap).items.map((x) => x.value), [5]);
});

test("13. TableView names pickable rows whose first cell is empty as Row N", () => {
  const spec: Table = { component: "table", title: "T", columns: [{ key: "a", label: "Name" }, { key: "b", label: "Val" }], rows: [["", "1"], ["B", "2"]] };
  const html = renderToStaticMarkup(<PickContext value={{ id: "1", picked: [], marked: [], toggle: () => {} }}><TableView spec={spec} /></PickContext>);
  assert.match(html, /aria-label="Row 1"/);
});

test("14. canNarrow hides narrowing when nothing valid would remain", () => {
  const radar3: RadarChart = { component: "radar_chart", title: "R", unit: null, axes: ["A", "B", "C"].map((label) => ({ label, max: 10 })), rows: [{ label: "X", values: [1, 2, 3] }] };
  assert.equal(canNarrow(radar3, ["A"]), false);
  const radar4: RadarChart = { ...radar3, axes: ["A", "B", "C", "D"].map((label) => ({ label, max: 10 })), rows: [{ label: "X", values: [1, 2, 3, 4] }] };
  assert.equal(canNarrow(radar4, ["D"]), true);
  assert.equal(canNarrow(radar4, ["D"], "only"), false);
  assert.equal(canNarrow(radar4, ["D"], "leave_out"), true);
  const tree1: Treemap = { component: "treemap", title: "T", unit: null, items: [{ label: "Media", parent: null, value: null }, { label: "Video", parent: "Media", value: 9 }] };
  assert.equal(canNarrow(tree1, ["Media"]), false);
  const flow1: Sankey = { component: "sankey", title: "S", unit: null, flows: [{ source: "A", target: "B", value: 5 }] };
  assert.equal(canNarrow(flow1, ["A → B"]), false);
  assert.equal(canNarrow(flow1, ["A"]), false);
  const barHtml = renderToStaticMarkup(<PickBar spec={radar4} names={["D"]} onChange={() => {}} onClear={() => {}} />);
  assert.doesNotMatch(barHtml, /Only this/);
  assert.match(barHtml, /Leave out/);
});
