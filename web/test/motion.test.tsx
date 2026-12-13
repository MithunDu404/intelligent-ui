import { test } from "node:test";
import assert from "node:assert/strict";
import { toOption } from "../src/components/bar-chart-option.ts";
import { toLineOption } from "../src/components/line-chart-option.ts";
import { after, keep, recall } from "../src/motion.ts";

const line = (...names: string[]) => toLineOption({ component: "line_chart", title: "S", unit: null, series: names.map((name) => ({ name, points: [{ x: "Jan", y: 1 }, { x: "Feb", y: 2 }] })) }) as any;

test("a line keeps its identity when another is left out", () => {
  const [all, fewer] = [line("Delhi", "Mumbai", "Pune"), line("Mumbai", "Pune")];
  assert.deepEqual(all.series.slice(1).map((s: any) => s.id), fewer.series.map((s: any) => s.id));
});

test("charts name every axis limit, so a merged update never keeps an old one", () => {
  const bar = toOption({ component: "bar_chart", title: "S", unit: null, bars: [{ label: "Jan", value: 1 }] }) as any;
  for (const option of [bar, line("a")]) for (const key of ["min", "max"]) assert.ok(key in option.yAxis, key);
});

test("how a visual last looked is handed on once", () => {
  keep("chart-a", { width: 4 });
  assert.deepEqual(recall("chart-a"), { width: 4 });
  assert.equal(recall("chart-a"), undefined);
});

test("only the first few new parts follow one another", () => {
  assert.equal(after(0), 0);
  assert.ok(after(1) > 0);
  assert.equal(after(50), after(5));
});
