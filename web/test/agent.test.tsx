import { test } from "node:test";
import assert from "node:assert/strict";
import { prerenderToNodeStream } from "react-dom/static";
import type { Turn } from "voice-agent";
import { screenContext, showVisualTool, type DrawRequest, type OnScreen } from "../src/agent.ts";
import { Answer, closed } from "../src/Answer.tsx";
import { renumber } from "../src/saved.ts";
import { adviceFor, entriesFrom, langOf, stageFor, type Item } from "../src/entries.ts";
import { cellNumber, chartAsTable, copyText, otherChart, readableLabels, sortRows } from "../src/spec-text.ts";

const ctx = { spoken: false, signal: new AbortController().signal };
const table: OnScreen = { id: "v1", component: "table", prompt: "Compare the plans", streaming: false, stale: false,
  spec: { component: "table", title: "Plans", columns: [{ key: "p", label: "Plan" }], rows: [["Basic"]] } };

test("show_visual draws what the agent asked for and reports what is on its way", async () => {
  const asked: DrawRequest[] = [];
  const tool = showVisualTool(async (r) => { asked.push(r); return { id: "v1", component: "line_chart" }; });
  const args = { intent: "Sales over time", kind: "line_chart" as const, data: "Jan 1, Feb 2", origin: "user" as const };
  const result = await tool.run(args, { ...ctx, spoken: true });
  assert.deepEqual(asked, [{ text: "Sales over time", kind: "line_chart", data: "Jan 1, Feb 2", origin: "user" }]);
  assert.equal(result.shown, true);
  assert.equal(tool.label!(args, result), "Showing a line chart");
  const none = await showVisualTool(async () => null).run(args, ctx);
  assert.deepEqual(none, { shown: false, reason: "no visual fits this" });
});

test("a visual that can't start, or a made-up kind, is an error the model is told about", async () => {
  const args = { intent: "x", kind: "table" as const, data: "", origin: "memory" as const };
  await assert.rejects(async () => showVisualTool(async () => { throw new Error("no credit left"); }).run(args, ctx), /no credit left/);
  await assert.rejects(async () => showVisualTool(async () => null).run({ ...args, kind: "pie" as never }, ctx), /kind must be one of/);
  await assert.rejects(async () => showVisualTool(async () => null).run({ ...args, origin: "the web" as never }, ctx), /origin must be one of/);
});

test("the agent sees the data of each visual, its state and which one the user is looking at", () => {
  const text = screenContext([{ ...table, id: "v2", failed: "Stopped", spec: undefined, prompt: "A map" }, { ...table, viewing: true }]);
  assert.match(text, /failed: Stopped/);
  assert.match(text, /table v1 \(finished, the user is looking at it\), asked for as "Compare the plans" .*\["Basic"\]/);
  assert.equal(screenContext([]), "No visuals are on screen.");
});

test("a widget's code and very long data stay out of the context", () => {
  const widget: OnScreen = { ...table, component: "widget", spec: { component: "widget", title: "EMI", html: "<script>secret()</script>" } };
  assert.doesNotMatch(screenContext([widget]) , /secret/);
  const long: OnScreen = { ...table, spec: { component: "table", title: "T", columns: [], rows: Array(900).fill(["abc"]) } };
  assert.ok(screenContext([long]) .length < 1600);
});

const turns: Turn[] = [
  { id: 1, role: "user", text: "Compare the plans" },
  { id: 2, role: "assistant", text: "**Max** has the most data.", steps: [{ id: 3, tool: "show_visual", label: "Showing a table", ok: true, status: "done" }] },
  { id: 4, role: "user", text: "Which is cheapest?" },
  { id: 5, role: "assistant", text: "", error: "The key has used up its credit." },
];
const item = (id: string, order: number, over: Partial<Item> = {}): Item => ({ id, order, component: "table", spec: table.spec,
  req: { text: "x", kind: "table", origin: "user" }, streaming: false, stale: false, ...over });

test("each question shows its own visual, or keeps the last one when it has none", () => {
  const entries = entriesFrom(turns);
  assert.deepEqual(entries.map((e) => [e.order, e.question, e.error]), [[1, "Compare the plans", undefined], [4, "Which is cheapest?", "The key has used up its credit."]]);
  const items = [item("a", 1)];
  assert.deepEqual([stageFor(entries, items, 1)!.visuals[0].id, stageFor(entries, items, 1)!.carried], ["a", false]);
  assert.deepEqual([stageFor(entries, items, 4)!.visuals[0].id, stageFor(entries, items, 4)!.carried], ["a", true]);
  assert.equal(stageFor(entries, [item("a", 1), item("b", 4)], 4)!.visuals[0].id, "b");
  assert.equal(stageFor(entries, [item("a", 1, { removed: true })], 4)!.visuals.length, 0);
  assert.equal(stageFor(entries, [item("a", 1), item("b", 4, { removed: true })], 4)!.visuals.length, 0, "a removed visual leaves its space empty");
  assert.equal(stageFor(entries, items, 99), null);
});

test("a visual drawn for a question that was then replaced moves to the question that replaced it", () => {
  const entries = entriesFrom([{ id: 1, role: "user", text: "a" }, { id: 2, role: "assistant", text: "b" }, { id: 7, role: "user", text: "c d" }]);
  assert.equal(stageFor(entries, [item("v", 4)], 7)!.visuals[0].id, "v");
});

test("an answer shows the question, the words, the source, and a way to retry", async () => {
  const [first, second] = entriesFrom(turns);
  const render = async (el: React.ReactElement) => {
    const { prelude } = await prerenderToNodeStream(el);
    let out = ""; for await (const c of prelude) out += c; return out;
  };
  const noop = () => {};
  const good = await render(<Answer entry={first} visuals={[item("a", 1)]} carried={false} actions={() => ({ onRemove: noop, onRedraw: noop })} />);
  assert.match(good, /<h1[^>]*>Compare the plans<\/h1>/);
  assert.match(good, /<strong>Max<\/strong>/);
  assert.match(good, /From your message/);
  const bad = await render(<Answer entry={second} visuals={[]} carried={false} onRetry={noop} actions={() => ({ onRemove: noop, onRedraw: noop })} />);
  assert.match(bad, /used up its credit/);
  assert.match(bad, /Try again/);
  const stopped = await render(<Answer entry={first} visuals={[item("a", 1, { failed: "Stopped" })]} carried={false} actions={() => ({ onRemove: noop, onRedraw: noop })} />);
  assert.match(stopped, /Stopped early/);
  assert.match(stopped, /Draw again/);
});

test("bold marks never show while the text is still arriving", () => {
  assert.deepEqual(["a **", "a **b", "a **b*", "a **b**", "plain"].map(closed), ["a ", "a **b**", "a **b**", "a **b**", "plain"]);
});

test("charts read as tables, and Copy gives text that pastes into a sheet", () => {
  const bars = { component: "bar_chart" as const, title: "Prices", unit: "Rs", bars: [{ label: "Basic", value: 1299 }] };
  assert.equal(copyText(bars), "Name\tRs\nBasic\t1299");
  const lines = { component: "line_chart" as const, title: "S", unit: null, series: [
    { name: "a", points: [{ x: "Jan", y: 1 }] }, { name: "b", points: [{ x: "Feb", y: 2 }] }] };
  assert.deepEqual(chartAsTable(lines, String).rows, [["Jan", "1", ""], ["Feb", "", "2"]]);
  assert.equal(copyText({ component: "math", latex: "a^2" }), "a^2");
});

test("a new conversation never shows the last one's visual, and a deleted answer lends nothing", () => {
  const [a, b] = [...entriesFrom([turns[0]], 100), ...entriesFrom([turns[2]], 200)];
  assert.equal(stageFor([a, b], [item("a", 1)], 4)!.visuals.length, 0);
  assert.equal(stageFor([a, { ...b, talk: 100 }], [item("a", 1)], 4)!.visuals.length, 1);
  assert.equal(stageFor([{ ...a, gone: true }, { ...b, talk: 100 }], [item("a", 1)], 4)!.visuals.length, 0);
});

test("saved conversations come back below zero, in order, with their own visuals", () => {
  const older = { entries: entriesFrom(turns, 100), items: [item("a", 1), item("b", 3)] };
  const newer = { entries: entriesFrom([turns[0]], 200), items: [item("c", 1)] };
  const { entries, items } = renumber([older, newer]);
  assert.deepEqual(entries.map((e) => e.talk), [100, 100, 200]);
  assert.ok(entries.every((e, i) => e.order < 0 && (i === 0 || e.order > entries[i - 1].order)));
  assert.deepEqual(entries.map((e) => stageFor(entries, items, e.order)!.visuals.map((v) => v.id)), [["a"], ["b"], ["c"]]);
});

test("the agent hears about an earlier answer only when the user went back to one", () => {
  assert.match(screenContext([], { question: "Compare the plans", text: "Max is dearest." }), /earlier answer open.*Compare the plans.*Max is dearest/);
  assert.doesNotMatch(screenContext([table]), /earlier answer/);
});

test("errors say what to do, when there is something to do", () => {
  assert.match(adviceFor("Out of credit.")!, /openrouter\.ai/);
  assert.match(adviceFor("Failed to fetch")!, /server is running/);
  assert.equal(adviceFor("Something odd."), undefined);
});

test("text is tagged with its language for nine Indian scripts", () => {
  assert.deepEqual(["hello", "नमस्ते", "আমার", "வணக்கம்", "నమస్తే"].map(langOf), [undefined, "hi", "bn", "ta", "te"]);
});

test("dates read as people write them, and other labels are left alone", () => {
  assert.deepEqual(readableLabels(["2026-01-01", "2026-02-24"]), ["1 Jan", "24 Feb"]);
  assert.deepEqual(readableLabels(["2025-12-31", "2026-01-01"]), ["31 Dec 2025", "1 Jan 2026"]);
  assert.deepEqual(readableLabels(["2026-01", "2026-02"]), ["Jan 2026", "Feb 2026"]);
  assert.deepEqual(readableLabels(["2026-01-01", "total"]), ["2026-01-01", "total"]);
});

test("bars and lines swap only where both make sense", () => {
  const bars = (labels: string[]) => ({ component: "bar_chart" as const, title: "T", unit: null, bars: labels.map((label, value) => ({ label, value })) });
  assert.equal(otherChart(bars(["Jul", "Aug", "Sep"]))!.component, "line_chart");
  assert.equal(otherChart(bars(["Delhi", "Mumbai", "Pune"])), null);
  const line = otherChart(bars(["2021", "2022", "2023"])) as any;
  assert.equal(otherChart(line)!.component, "bar_chart");
  assert.equal(otherChart({ ...line, series: [line.series[0], line.series[0]] }), null);
});

test("tables sort by amount, not by spelling, with blanks last", () => {
  assert.deepEqual(["₹1,299", "(4.5)", "-8%", "2 lakh", "Rs 99", "none"].map(cellNumber), [1299, -4.5, -8, 200000, 99, null]);
  const rows = [["a", "₹1,299"], ["b", ""], ["c", "₹99"], ["d", "₹449"]];
  assert.deepEqual(sortRows(rows, 1, true, true), [0, 3, 2, 1]);
  assert.deepEqual(sortRows(rows, 1, true, false), [2, 3, 0, 1]);
});
