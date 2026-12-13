import { test } from "node:test";
import assert from "node:assert/strict";
import type { Turn } from "voice-agent";
import { askUserTool, changeVisualTool, screenContext, showVisualTool, type OnScreen } from "../src/agent.ts";
import { attach, sizeOf } from "../src/attach.ts";
import { checkNumbers, doubtful, numbersIn } from "../src/check-numbers.ts";
import { pressed } from "../src/components/line-press.ts";
import { badCell, canNarrow, change, changesBetween, factsOf, fromGrid, partLabel, partsOf, pasteInto, progressOf, sharedScale, toGrid, totalsOf } from "../src/edit-spec.ts";
import { entriesFrom, foldsOf, isReply, showVersion, touch, withVersion, wordsFor, type Item } from "../src/entries.ts";
import { sourceText } from "../src/Figure.tsx";
import { loadTalks, renumber, saveTalks } from "../src/saved.ts";
import { csvText } from "../src/spec-text.ts";
import type { BarChart, Table } from "../src/visual-spec.gen.ts";

const bars = (values: Record<string, number>, unit: string | null = null) => ({ component: "bar_chart" as const, title: "Signups", unit, bars: Object.entries(values).map(([label, value]) => ({ label, value })) });
const lines = { component: "line_chart" as const, title: "Orders", unit: null, series: [
  { name: "Delhi", points: [{ x: "Jan", y: 10 }, { x: "Feb", y: 20 }] }, { name: "Pune", points: [{ x: "Jan", y: 40 }, { x: "Feb", y: 30 }] }] };
const table = { component: "table" as const, title: "Plans", columns: [{ key: "p", label: "Plan" }, { key: "d", label: "Data" }, { key: "r", label: "Price" }],
  rows: [["Basic", "2 GB", "₹299"], ["Plus", "3 GB", "₹449"], ["Max", "No limit", "₹699"]] };
const ctx = { spoken: false, signal: new AbortController().signal };

test("parts can be kept, left out and highlighted, however they are spelled", () => {
  const months = bars({ Jul: 120, Aug: 180, Nov: 390 });
  assert.deepEqual((change(months, "leave_out", ["jul "]).spec as typeof months).bars.map((b) => b.label), ["Aug", "Nov"]);
  assert.equal(change(months, "only", ["Jul", "Nov"]).what, "Only Jul and Nov");
  assert.deepEqual(change(months, "highlight", ["nov"]).marked, ["Nov"]);
  assert.equal(change(months, "highlight", ["nov"]).spec, months, "highlighting does not touch the data");
  assert.deepEqual((change(lines, "only", ["Pune"]).spec as typeof lines).series.map((s) => s.name), ["Pune"]);
  assert.deepEqual((change(lines, "leave_out", ["Jan"]).spec as typeof lines).series[0].points, [{ x: "Feb", y: 20 }]);
  assert.deepEqual((change(table, "leave_out", ["Data"]).spec as typeof table).rows[0], ["Basic", "₹299"]);
  assert.deepEqual((change(table, "only", ["Max"]).spec as typeof table).rows, [["Max", "No limit", "₹699"]]);
});

test("a change that can't be made says why, and lists what there is", () => {
  assert.throws(() => change(bars({ Jul: 1, Aug: 2 }), "only", ["December"]), /"December" is not in it\. Choose from: Jul; Aug/);
  assert.throws(() => change(bars({ Jul: 1, Aug: 2 }), "leave_out", ["Jul", "Aug"]), /nothing to show/);
  assert.throws(() => change(lines, "as_bars"), /several lines/);
  assert.throws(() => change({ component: "math", latex: "x" }, "highlight", ["x"]), /Only charts/);
});

test("the same numbers show as bars, lines or a table, and sort", () => {
  assert.deepEqual(change(table, "as_bars").spec, { component: "bar_chart", title: "Plans: Price", unit: "₹", bars: [{ label: "Basic", value: 299 }, { label: "Plus", value: 449 }, { label: "Max", value: 699 }] });
  assert.throws(() => change(table, "as_bars", ["Data"]), /Name a column of numbers: Price/);
  assert.equal((change(bars({ a: 1, b: 2 }), "as_lines").spec as typeof lines).series[0].points.length, 2);
  assert.deepEqual((change(bars({ a: 1, b: 3, c: 2 }), "largest_first").spec as ReturnType<typeof bars>).bars.map((b) => b.label), ["b", "c", "a"]);
  assert.equal((change(table, "largest_first", ["price"]).spec as typeof table).rows[0][0], "Max");
});

test("Only this and Leave out are offered only where something would be left", () => {
  assert.equal(canNarrow(bars({ a: 1, b: 2 }), ["a"]), true);
  assert.equal(canNarrow(bars({ a: 1, b: 2 }), ["a", "b"]), false);
  assert.equal(canNarrow(lines, ["Delhi"]), true);
  assert.equal(canNarrow(lines, ["Delhi, Jan"]), false);
  assert.equal(canNarrow({ component: "diagram", title: "T", mermaid: "flowchart LR" }, ["A"]), false);
});

test("a picked part is named with its value", () => {
  assert.equal(partLabel(bars({ Nov: 390 }, "%"), ["Nov"]), "Nov: 390%");
  assert.equal(partLabel(lines, ["Delhi, Feb"]), "Delhi, Feb: 20");
  assert.equal(partLabel(table, ["Max"]), "Max");
  assert.equal(partLabel(table, ["Basic", "Max"]), "Basic and Max");
  const days = bars({ "2026-01-01": 5, "2026-01-02": 6 });
  assert.equal(partLabel(days, ["2026-01-01"]), "1 Jan: 5");
  assert.equal(change(days, "leave_out", ["1 jan"]).what, "Without 1 Jan");
  const daily = { ...lines, series: lines.series.map((s) => ({ ...s, points: [{ x: "2026-01-01", y: 1 }] })) };
  assert.equal(partLabel(daily, ["Delhi, 2026-01-01"]), "Delhi, 1 Jan: 1");
  assert.deepEqual(partsOf(lines).map((p) => p.name), ["Delhi", "Pune", "Jan", "Feb", "Delhi, Jan", "Delhi, Feb", "Pune, Jan", "Pune, Feb"]);
});

test("a press on several lines finds the point, then the line, then the date", () => {
  const px = ([x, y]: [number, number]) => [x * 200, 100 - y];
  const at = (x: number, y: number) => pressed(lines, px, x / 200, x, y);
  assert.equal(at(202, 82), "Delhi, Feb");
  assert.equal(at(100, 86), "Delhi");
  assert.equal(at(100, 20), "Feb");
  assert.equal(at(230, 72), "Pune");
});

test("amounts are found as people write them", () => {
  assert.deepEqual([...numbersIn("₹1,299 and 2.5 lakh, १२० units")], [1299, 2.5, 250000, 120]);
});

test("numbers the user never gave are found, whatever the model claims", () => {
  const said = numbersIn("Jul 120, Aug 180, Nov 390");
  assert.equal(checkNumbers(bars({ Jul: 120, Aug: 180, Nov: 390 }), said)!.missing.size, 0);
  const made = checkNumbers(bars({ Jul: 120, Sep: 240, Loss: -180 }), said)!;
  assert.deepEqual([made.total, ...made.missing], [3, "1,1"]);
  assert.deepEqual([...checkNumbers(table, numbersIn("Basic 299 with 2 GB, Plus 449, Max 699"))!.missing], ["1,1"]);
  assert.equal(checkNumbers({ component: "math", latex: "2" }, said), null);
  assert.equal(sourceText("user", made), "1 of 3 numbers didn't come from you");
  assert.equal(sourceText("user", { total: 3, missing: new Set(), worked: 0 }), "All 3 numbers came from you");
  assert.equal(sourceText("user", { total: 4, missing: new Set(), worked: 1 }), "3 numbers came from you, and 1 is worked out from them");
  assert.match(sourceText("memory", made), /AI's memory, not checked/);
  assert.equal(sourceText("sample", null), "Sample data");
});

test("data edited by hand goes back exactly, and bad numbers are caught", () => {
  for (const spec of [bars({ a: 1.5, b: -2 }), lines, table]) assert.deepEqual(fromGrid(spec, toGrid(spec)), spec);
  const grid = toGrid(bars({ a: 1 }));
  assert.equal(badCell(grid, "1,200", 1, bars({})), false);
  assert.equal(badCell(grid, "lots", 1, bars({})), true);
  assert.deepEqual(fromGrid(bars({ a: 1 }), { ...grid, rows: [["a", "1,200"], ["", ""]] }), bars({ a: 1200 }));
  assert.deepEqual(pasteInto([["a", "1"]], 2, [0, 0], "x\t5\ny\t6\n"), [["x", "5"], ["y", "6"]]);
});

test("two charts share a scale only when they measure the same thing", () => {
  assert.deepEqual(sharedScale(bars({ a: 5 }), bars({ b: 90 })), [0, 100]);
  assert.equal(sharedScale(bars({ a: 5 }, "kg"), bars({ b: 90 })), null);
  assert.equal(sharedScale(bars({ a: 5 }), lines), null);
});

test("a half-drawn visual says how far it is", () => {
  assert.equal(progressOf(bars({ a: 1, b: 2 })), ", 2 bars so far");
  assert.equal(progressOf({ component: "table", rows: [["a"]] }), ", 1 row so far");
  assert.equal(progressOf(undefined), "");
});

const turns: Turn[] = [
  { id: 1, role: "user", text: "Show signups" }, { id: 2, role: "assistant", text: "They tripled." },
  { id: 3, role: "user", text: "leave out July" }, { id: 4, role: "assistant", text: "Without Jul." },
  { id: 5, role: "user", text: "Why?" }, { id: 6, role: "assistant", text: "Because." },
];
const first: Item = { id: "v", order: 1, component: "bar_chart", spec: bars({ Jul: 1, Aug: 2 }), req: { text: "x", kind: "bar_chart", origin: "user" }, streaming: false, stale: false };
const second = withVersion(first, { component: "bar_chart", spec: bars({ Aug: 2 }), req: first.req, stale: false, what: "Without Jul", by: 3 });

test("a question that only changed the visual belongs to the answer it changed", () => {
  const entries = entriesFrom(turns);
  const folds = foldsOf([second], entries);
  assert.deepEqual([...folds].map(([a, b]) => [a.order, b.order]), [[3, 1]]);
  assert.equal(foldsOf([second, { ...first, id: "w", order: 3 }], entries).size, 0, "a question with its own visual keeps its page");
});

test("Undo brings back the old picture and the old words, and keeps the new version", () => {
  const entries = entriesFrom(turns);
  assert.deepEqual([wordsFor(entries[0], [second], entries)].map((w) => [w.said.text, w.old]), [["They tripled.", true]], "a bare confirmation does not replace the answer");
  const told = entries.map((e) => (e.order === 3 ? { ...e, text: "August leads now." } : e));
  assert.deepEqual([wordsFor(told[0], [second], told)].map((w) => [w.said.text, w.old]), [["August leads now.", false]]);
  const asLine = withVersion(first, { ...second.versions![0], ...change(first.spec as ReturnType<typeof bars>, "as_lines"), by: 3 });
  assert.equal(wordsFor(entries[0], [asLine], entries).old, false, "another form of the same numbers");
  const back = showVersion(second, 0);
  assert.deepEqual(back.spec, first.spec);
  assert.deepEqual(wordsFor(entries[0], [back], entries), { said: entries[0], old: false });
  assert.deepEqual(showVersion(back, 1).spec, second.spec);
});

test("versions still belong to the right questions after a reload", () => {
  const { entries, items } = renumber([{ entries: entriesFrom(turns, 100), items: [second] }]);
  assert.deepEqual([...foldsOf(items, entries)].map(([a, b]) => [a.question, b.question]), [["leave out July", "Show signups"]]);
});

test("the agent's change runs at once and says what happened; mistakes go back to it", async () => {
  const asked: unknown[] = [];
  const tool = changeVisualTool((...args) => { asked.push(args); return { what: "Without Jul", spec: bars({ Aug: 2 }) }; });
  const args = { id: "v", change: "leave_out" as const, names: ["Jul"] };
  const result = await tool.run(args, ctx);
  assert.deepEqual(asked, [["v", "leave_out", ["Jul"], ""]]);
  assert.match(result.now, /"Aug"/);
  assert.deepEqual([tool.reply!(args, result, "en"), tool.reply!(args, result, "hi")], ["Without Jul.", undefined]);
  await assert.rejects(async () => tool.run({ ...args, change: "explode" as never }, ctx), /change must be one of/);
});

test("the agent can ask back with two or three answers to click", async () => {
  let offered: string[] = [];
  const tool = askUserTool((o) => { offered = o; });
  await tool.run({ question: "For how long?", options: ["10 years", " 20 years "] }, ctx);
  assert.deepEqual(offered, ["10 years", "20 years"]);
  assert.equal(tool.reply!({ question: "For how long?", options: [] }, "", "en"), "For how long?");
  const aloud = askUserTool(() => {}, () => true);
  assert.equal(aloud.reply!({ question: "For how long?", options: ["10 years", "20 years"] }, "", "en"), "For how long? 10 years, or 20 years?", "someone talking may not be looking");
  await assert.rejects(async () => tool.run({ question: "Sure?", options: ["Yes"] }, ctx), /two or three/);
});

test("a redraw names the visual it replaces, and an assumption travels with it", async () => {
  const seen: unknown[] = [];
  const tool = showVisualTool(async (req, replaces) => { seen.push(req.assumed, replaces); return { id: "v", component: "table" }; });
  const args = { intent: "x", kind: "table" as const, data: "", origin: "estimate" as const };
  await tool.run({ ...args, replaces: "v", assumed: "20 years" }, ctx);
  await tool.run({ ...args, replaces: " ", assumed: "" }, ctx);
  assert.deepEqual(seen, ["20 years", "v", undefined, undefined]);
});

test("the agent is told what was picked and what was said before, and the context stays in its limit", () => {
  const item: OnScreen = { id: "v1", component: "bar_chart", prompt: "Signups", streaming: false, stale: false, spec: bars({ Nov: 390 }), viewing: true, picked: ["Nov"] };
  const text = screenContext([item], undefined, [{ question: "Old question", text: "Old answer" }]);
  assert.match(text, /picked these parts of visual v1.*: Nov/);
  assert.match(text, /Earlier in this conversation:\n- The user asked: "Old question"/);
  const many = Array.from({ length: 30 }, (_, i) => ({ ...item, id: `x${i}`, viewing: i === 29, picked: undefined, spec: bars(Object.fromEntries(Array.from({ length: 40 }, (_, k) => [`Label ${k}`, k]))) }));
  const long = screenContext(many);
  assert.ok(long.length < 6000);
  assert.match(long, /x29 \(finished, the user is looking at it\)/);
  assert.match(long, /older ones left out/);
});

test("numbers are read however they are typed or said, and a lost minus is noticed", () => {
  for (const text of ["60,70,90,95", "120,180,240", "60, 70, 90 and 95"]) {
    const said = numbersIn(text);
    assert.ok(text.match(/\d+/g)!.every((n) => said.has(Number(n))), text);
  }
  assert.deepEqual([...numbersIn("ten, twenty and thirty five, three hundred and twenty, two lakh")], [10, 20, 35, 320, 2, 200000]);
  assert.deepEqual([...numbersIn("it was -8, from 10-20")], [-8, 10, 20]);
  assert.equal(checkNumbers(bars({ Q2: 8 }), numbersIn("Q2 was -8"))!.missing.size, 1);
  assert.equal(checkNumbers(bars({ Q2: -8 }), numbersIn("a loss of 8"))!.missing.size, 0);
});

test("a total or an average of the user's numbers is worked out, not doubted", () => {
  const said = numbersIn("Jan 10, Feb 20");
  const rows = (last: string): Table => ({ ...table, columns: table.columns.slice(0, 2), rows: [["Jan", "10"], ["Feb", "20"], ["All", last]] });
  assert.deepEqual(["30", "15", "31"].map((n) => { const c = checkNumbers(rows(n), said)!; return [c.worked, c.missing.size]; }), [[1, 0], [1, 0], [0, 1]]);
  assert.deepEqual(doubtful(bars({ Jan: 10, Mar: 99 }), checkNumbers(bars({ Jan: 10, Mar: 99 }), said)!.missing), ["Mar"]);
});

test("same-named parts are told apart, and a bare name means all of them", () => {
  const twice: Table = { ...table, rows: [["Delhi", "1", "2"], ["Delhi", "3", "4"], ["Pune", "5", "6"]] };
  assert.deepEqual(partsOf(twice).map((p) => p.name), ["Delhi (1)", "Delhi (2)", "Pune"]);
  assert.deepEqual((change(twice, "leave_out", ["Delhi (2)"]).spec as Table).rows.map((x) => x[1]), ["1", "5"]);
  assert.deepEqual((change(twice, "leave_out", ["delhi"]).spec as Table).rows.map((x) => x[1]), ["5"]);
});

test("a table becomes bars only when its column counts one thing, and keeps the unit", () => {
  const of = (...cells: string[]): Table => ({ ...table, columns: table.columns.slice(0, 2), rows: cells.map((c, i) => [`r${i}`, c]) });
  assert.throws(() => change(of("2 GB", "500 MB"), "as_bars"), /mixes GB, MB/);
  assert.deepEqual(["Rs 299", "₹299", "2 GB a day", "4.5%", "2 lakh", "12"].map((c) => (change(of(c, c), "as_bars").spec as BarChart).unit), ["₹", "₹", "GB a day", "%", null, null]);
});

test("picked numbers are compared and added up by the app", () => {
  const year = bars({ Jul: 120, Aug: 180, Nov: 390 });
  assert.equal(factsOf(year, ["Nov", "Jul"]), "Nov is 270 more than Jul (+225%)");
  assert.equal(factsOf(year, ["Jul", "Aug", "Nov"]), "Total 690, average 230");
  assert.equal(factsOf(bars({ a: 10, b: 12 }, "%"), ["a", "b"]), "b is 2 points more than a");
  assert.equal(factsOf(bars({ a: 10, b: 12, c: 14 }, "%"), ["a", "b", "c"]), "Average 12%");
  assert.equal(factsOf(year, ["Jul"]), "");
});

test("a new change after Undo drops what was undone, and the agent's undo is the same Undo", () => {
  const back = showVersion(second, 0);
  const next = withVersion(back, { component: "bar_chart", spec: first.spec, req: first.req, stale: false, what: "Aug highlighted", marked: ["Aug"] });
  assert.deepEqual(next.versions!.map((v) => v.what), ["First version", "Aug highlighted"]);
  const entries = entriesFrom(turns);
  assert.deepEqual([...foldsOf([next], entries)].map(([a, b]) => [a.order, b.order]), [[3, 1]], "the question whose change was undone still belongs here");
});

test("an answer to what was asked back is told from a new question", () => {
  const choices = ["10 years", "20 years"];
  assert.deepEqual(["20 years", "20 years please", "15", "maybe 15 years", "make a map", "which one?", "show signups for 120 years of data, not 20 years at all"].map((q) => isReply(q, choices)),
    [true, true, true, true, false, false, false]);
});

test("a later answer can describe the version on show", () => {
  const entries = [...entriesFrom(turns), { ...entriesFrom(turns)[0], order: 9, question: "What stands out now?", text: "Only August is left." }];
  const reworded = touch({ ...second, versions: second.versions!.map((v, i) => (i === 1 ? { ...v, words: 9 } : v)) }, 9);
  assert.deepEqual([wordsFor(entries[0], [reworded], entries)].map((w) => [w.said.text, w.old]), [["Only August is left.", false]]);
  assert.equal(foldsOf([reworded], entries).size, 2);
});

test("a file keeps whole lines, and says when some are left out", () => {
  assert.deepEqual(attach("a.csv", "x,1\r\ny,2\n"), { name: "a.csv", text: "x,1\ny,2", lines: 2 });
  const big = attach("b.csv", Array(9000).fill("abc,1").join("\n"));
  assert.ok(big.text.length <= 16_000 && big.text.endsWith("abc,1"));
  assert.match(sizeOf(big), /^first 2,\d{3} of 9,000 lines$/);
  assert.match(screenContext([], undefined, [], big), /attached the file "b\.csv" \(first 2,/);
  assert.ok(screenContext([], undefined, [], big).length < 2200);
});

test("saved as CSV, commas and quotes stay inside their cells", () => {
  assert.equal(csvText({ ...table, columns: table.columns.slice(0, 2), rows: [['a "b"', "1,200"]] }).split("\r\n")[1], '"a ""b""","1,200"');
});

test("two tabs, a damaged conversation and a full list lose nothing", () => {
  const kept = new Map<string, string>();
  const storage = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) };
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: new Proxy(storage, { ownKeys: () => [...kept.keys()], getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }) }) });
  const entry = (question: string, order = 1, talk = 100) => ({ ...entriesFrom(turns, talk)[0], question, order });
  kept.set("iui-talk-100", JSON.stringify({ entries: [entry("one")], items: [] }));
  kept.set("iui-talk-200", "{broken");
  const [a, b] = [loadTalks(), loadTalks()];
  assert.deepEqual([a.entries.length, a.damaged], [1, 1]);
  const add = (t: ReturnType<typeof loadTalks>, q: string) => saveTalks({ entries: [...t.entries, entry(q)], items: [] }, () => undefined, t);
  assert.equal(add(a, "from a").size, 0);
  assert.equal(add(b, "from b").size, 1);
  const asked = [...kept].filter(([k]) => k !== "iui-talk-200").map(([, v]) => JSON.parse(v).entries.map((e: { question: string }) => e.question));
  assert.deepEqual(asked, [["one", "from a"], ["one", "from b"]]);
  assert.equal(kept.get("iui-talk-200"), "{broken");
  Reflect.deleteProperty(globalThis, "localStorage");
});

test("two versions say what changed, and two charts say their totals", () => {
  const was = bars({ Jul: 120, Aug: 180 });
  assert.equal(changesBetween(was, bars({ Jul: 130, Aug: 180, Sep: 5 })), "Sep added. Jul was 120, now 130");
  assert.equal(changesBetween(was, bars({ Aug: 180 }, "people")), "Jul left out");
  assert.equal(changesBetween(was, change(was, "as_lines").spec), "");
  assert.equal(changesBetween(lines, { ...lines, series: lines.series.slice(0, 1) }), "Pune left out");
  assert.equal(totalsOf(was, bars({ a: 100 })), "Total 300 against 100");
  assert.equal(totalsOf(bars({ a: 1 }, "%"), bars({ a: 2 }, "%")), "");
});
