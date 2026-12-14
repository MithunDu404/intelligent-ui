import { test } from "node:test";
import assert from "node:assert/strict";
import { showVisualTool, type DrawRequest, type Made } from "../src/agent.ts";
import { Draft } from "../src/draft.ts";
import { entriesFrom, ownerOf, type Entry, type Item } from "../src/entries.ts";
import { asText, fromRows, rowsIn, soFar, takesRows, ROW_GUIDE, type Rows } from "../src/rows.ts";
import { Sketches } from "../src/sketches.ts";
import { validateSpec } from "../src/validate.ts";

const rows = (columns: string[], cells: string[][], more: Partial<Rows> = {}): Rows => ({ title: "T", columns, rows: cells, ...more });
const ctx = { spoken: false, signal: new AbortController().signal, callId: "c1" };

const GOOD: Record<string, Rows> = {
  bar_chart: rows(["name", "value"], [["Delhi", "1,200"], ["Pune", "-5"]], { unit: "people" }),
  pie_chart: rows(["name", "value"], [["Food", "₹300"], ["Rent", "₹900"]], { unit: "₹" }),
  funnel: rows(["name", "value"], [["Seen", "90"], ["Bought", "12"]]),
  line_chart: rows(["month", "2025", "2026"], [["2026-01", "4", "5"], ["2026-02", "", "7"]], { look: "area" }),
  table: rows(["Plan", "Price"], [["Basic", "₹299"], ["Max", ""]]),
  heatmap: rows(["", "Mon", "Tue"], [["9 am", "3", ""], ["5 pm", "8", "2"]]),
  scatter_chart: rows(["name", "group", "Age", "Height", "Weight"], [["A", "", "10", "140", ""], ["", "boys", "12", "150", "40"]]),
  sankey: rows(["from", "to", "value"], [["Pay", "Rent", "40"], ["Pay", "Food", "20"]]),
  treemap: rows(["name", "part of", "value"], [["Asia", "", ""], ["India", "Asia", "1400"]]),
  box_plot: rows(["name", "l", "q", "m", "u", "h"], [["A", "1", "2", "3", "4", "5"]]),
  candlestick: rows(["date", "o", "h", "l", "c"], [["2026-01-05", "10", "14", "9", "12"]]),
  timeline: rows(["event", "start", "end", "group", "note"], [["Landing", "1969-07-20", "", "", "On the Moon."], ["Station", "1998", "present"]]),
};

test("every kind that takes rows makes a whole visual from them, and is explained to the model", () => {
  for (const [kind, given] of Object.entries(GOOD)) {
    const spec = fromRows(kind, given);
    assert.ok(spec && spec.component === kind && validateSpec(spec).ok, kind);
    assert.ok(takesRows(kind) && Object.keys(ROW_GUIDE).some((k) => k.split(", ").includes(kind)), kind);
  }
  assert.deepEqual(fromRows("bar_chart", GOOD.bar_chart), { component: "bar_chart", title: "T", unit: "people", bars: [{ label: "Delhi", value: 1200 }, { label: "Pune", value: -5 }] });
  assert.deepEqual((fromRows("line_chart", GOOD.line_chart) as { series: unknown[] }).series[0], { name: "2025", points: [{ x: "2026-01", y: 4 }] });
  assert.equal(fromRows("drawing", GOOD.table), null);
});

test("rows that would draw something wrong are left to the visual writer", () => {
  const bad: [string, Rows][] = [
    ["bar_chart", rows(["n", "v"], [["A", "many"]])], ["bar_chart", rows(["n", "v"], [["A"]])], ["bar_chart", rows(["n", "v"], [["A", "1", "2"]])], ["bar_chart", rows(["n", "v"], [])],
    ["pie_chart", rows(["n", "v"], [["A", "-1"], ["B", "4"]])], ["line_chart", rows(["x", "a", "b"], [["1", "2", ""]])], ["line_chart", rows(["x", "a"], [["", "2"]])],
    ["table", rows(["a", "b"], [["1"]])], ["timeline", rows(["e", "s"], [["Landing", "one day"]])], ["sankey", rows(["f", "t", "v"], [["A", "B", "1"], ["B", "A", "1"]])],
    ["candlestick", rows(["d", "o", "h", "l", "c"], [["2026-01-05", "10", "9", "8", "12"]])], ["scatter_chart", rows(["n", "x", "y"], [["A", "1", "2"]])],
  ];
  for (const [kind, given] of bad) assert.equal(fromRows(kind, given), null, `${kind} ${JSON.stringify(given.rows)}`);
});

test("half-written JSON gives all that is whole in it, wherever it is cut", () => {
  const whole = { kind: "bar_chart", title: 'A "big" {x}, \\ [y]', columns: ["n", "v"], rows: [["a, b", "1"], ["c]", "2"]] };
  const json = JSON.stringify(whole);
  let most = 0;
  for (let i = 0; i <= json.length; i++) {
    const got = soFar(json.slice(0, i));
    for (const [key, value] of Object.entries(got)) if (key !== "rows" && key !== "columns") assert.equal(value, whole[key as "kind"]);
    const made = rowsIn(got);
    const spec = made && (fromRows("bar_chart", made, true) as { bars: { label: string }[] } | null);
    if (!spec) continue;
    assert.ok(spec.bars.length >= most && spec.bars.every((b, n) => b.label === whole.rows[n][0]));
    most = spec.bars.length;
  }
  assert.equal(most, 2);
  assert.deepEqual(soFar(json), whole);
});

test("show_visual passes on a finished visual, and the same facts as text to draw it again", async () => {
  const asked: [DrawRequest, string | undefined, Made][] = [];
  const tool = showVisualTool(async (...a) => { asked.push(a); return { id: "v1", component: "bar_chart" }; });
  const args = { intent: "Signups", kind: "bar_chart" as const, origin: "user" as const, alone: true, columns: ["name", "value"], rows: [["Jul", "120"]], unit: "people" };
  const result = await tool.run(args, ctx);
  const [req, , made] = asked[0];
  assert.equal(made.call, "c1");
  assert.deepEqual(made.spec, { component: "bar_chart", title: "Signups", unit: "people", bars: [{ label: "Jul", value: 120 }] });
  assert.equal(req.data, asText({ title: "", unit: "people", columns: args.columns, rows: args.rows }));
  assert.ok(tool.last!(args, result, ctx) && !tool.last!(args, result, { ...ctx, spoken: true }) && !tool.last!({ ...args, alone: false }, result, ctx));
  await tool.run({ ...args, use_file: true }, ctx);
  assert.equal(asked[1][2].spec, undefined, "a file has rows the model can't see");
  await tool.run({ ...args, rows: [["Jul", "a lot"]] }, ctx);
  assert.ok(!asked[2][2].spec && asked[2][0].data!.includes("a lot"));
});

test("charts are left to the visuals model when that is chosen in Settings", async () => {
  const asked: [DrawRequest, Made][] = [];
  const tool = showVisualTool(async (req, _r, made) => { asked.push([req, made]); return { id: "v1", component: "bar_chart" }; }, false);
  const told = JSON.stringify([tool.description, tool.parameters]);
  assert.ok(!/rows yourself|"columns"|"rows"|"look"/.test(told) && /rows yourself/.test(showVisualTool(async () => null).description));
  await tool.run({ intent: "Signups", kind: "bar_chart", origin: "user", columns: ["name", "value"], rows: [["Jul", "120"]] }, ctx);
  assert.ok(!asked[0][1].spec && asked[0][0].data!.includes("120"));
});

test("a visual shows while its call is written, and one that came to nothing is handed back", async () => {
  (globalThis as { window?: unknown }).window ??= globalThis;
  const items: Item[] = [];
  const sketches = new Sketches({ add: (it) => items.push(it), show: (id, to) => Object.assign(items.find((it) => it.id === id)!, to), order: () => 3, written: () => 12 });
  const hear = async (id: string, args: object, cut = 0) => { const json = JSON.stringify(args); sketches.hear({ id, tool: "show_visual", args: json.slice(0, json.length - cut) }); await new Promise((r) => setTimeout(r, 120)); };
  const args = { kind: "bar_chart", intent: "Signups", origin: "user", title: "Signups", columns: ["n", "v"], rows: [["Jul", "1"], ["Aug", "2"]] };
  await hear("a", { kind: "bar_chart", origin: "user", x: 1 });
  assert.ok(items.length === 1 && items[0].streaming && !items[0].spec && items[0].order === 3 && items[0].after === 12);
  await hear("a", args, 4);
  assert.equal((items[0].spec as { bars: unknown[] }).bars.length, 1);
  assert.equal(sketches.take("a"), items[0].id);
  assert.equal(sketches.take("a"), undefined);
  await hear("b", { ...args, replaces: "v1" });
  await hear("c", { ...args, kind: "auto" });
  assert.equal(items.length, 1);
  await hear("d", { ...args, kind: "diagram" });
  assert.deepEqual(sketches.left(), [items[1].id]);
  assert.deepEqual(sketches.left(), []);
});

test("the owner of a visual is found the same way in a long history", () => {
  const entries = entriesFrom(Array.from({ length: 40 }, (_, i) => ({ id: i * 3 - 60, role: "user" as const, text: `${i}` }))) as Entry[];
  for (let order = -70; order < 70; order++) assert.equal(ownerOf({ order } as Item, entries), entries.find((e) => e.order >= order));
});

test("the text box tells only its listeners, and only of a change", () => {
  const draft = new Draft("a");
  let told = 0;
  const off = draft.subscribe(() => told++);
  draft.set("a"); draft.set("b"); off(); draft.set("c");
  assert.ok(told === 1 && draft.get() === "c");
});
