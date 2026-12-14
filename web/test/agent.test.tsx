import { test } from "node:test";
import assert from "node:assert/strict";
import { prerenderToNodeStream } from "react-dom/static";
import type { Turn } from "voice-agent";
import { SYSTEM_PROMPT, screenContext, showVisualTool, systemFor, type DrawRequest, type OnScreen } from "../src/agent.ts";
import { TurnView, closed, unchanged, type Doing, type TurnProps } from "../src/Turn.tsx";
import { renumber } from "../src/saved.ts";
import { adviceFor, entriesFrom, langOf, pieces, placesOf, type Item } from "../src/entries.ts";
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
  assert.equal(screenContext([]), "There are no visuals in this conversation yet.");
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

const act = new Proxy({} as Doing, { get: () => () => () => {} });
const turn = (over: Partial<TurnProps>): TurnProps => ({ entry: entriesFrom(turns)[0], visuals: [], moved: [], movedTo: [], removed: [], said: new Set(), act, ...over });

test("a reply shows the message, the words, the visual with its source, and a way to try again", async () => {
  const [first, second] = entriesFrom(turns);
  const render = async (over: Partial<TurnProps>) => {
    const { prelude } = await prerenderToNodeStream(<TurnView {...turn(over)} />);
    let out = ""; for await (const c of prelude) out += c; return out;
  };
  const good = await render({ entry: first, visuals: [item("a", 1)] });
  assert.match(good, /<h2[^>]*>.*Compare the plans<\/h2>/);
  assert.match(good, /<strong>Max<\/strong>/);
  assert.match(good, /From your message/);
  assert.doesNotMatch(good, /Try again/);
  const bad = await render({ entry: second, newest: true });
  assert.match(bad, /used up its credit/);
  assert.match(bad, /Try again/);
  const stopped = await render({ entry: first, visuals: [item("a", 1, { failed: "Stopped" })] });
  assert.match(stopped, /Stopped early/);
  assert.match(stopped, /Draw again/);
  const left = await render({ entry: first, moved: [item("a", 1)], movedTo: [4] });
  assert.match(left, /aria-label="Plans is further down now/);
});

test("words and visuals keep the order they were written in", () => {
  const show = (text: string, ...visuals: Item[]) => pieces(text, visuals).map((p) => (typeof p === "string" ? p : `[${p.id}]`));
  assert.deepEqual(show("They tripled. Check March.", item("a", 1, { after: 13 })), ["They tripled.", "[a]", "Check March."]);
  assert.deepEqual(show("They tripled.", item("a", 1, { after: 0 })), ["[a]", "They tripled."]);
  assert.deepEqual(show("", item("a", 1, { after: 0 })), ["[a]"], "a visual alone");
  assert.deepEqual(show("Just words."), ["Just words."]);
  assert.deepEqual(show("Old reply.", item("a", 1)), ["Old reply.", "[a]"], "saved before the order was kept");
  assert.deepEqual(show("Shown as a line.", item("a", 1, { after: 0, touched: [4] })), ["Shown as a line.", "[a]"], "moved here by a later message");
  assert.deepEqual(show("One. Two.", item("b", 3, { after: 4 }), item("a", 2, { after: 4 })), ["One.", "[a]", "[b]", "Two."]);
});

test("a reply is drawn again only when something in it changed", () => {
  const a = turn({ visuals: [item("a", 1)] });
  assert.ok(unchanged(a, { ...a, entry: { ...a.entry }, visuals: [...a.visuals] }));
  assert.ok(!unchanged(a, { ...a, entry: { ...a.entry, text: "more" } }));
  assert.ok(!unchanged(a, { ...a, visuals: [{ ...a.visuals[0] }] }));
  assert.ok(!unchanged(a, { ...a, picked: ["Basic"] }));
});

test("the agent picks words, a visual or both, and is told when the visual is the whole answer", async () => {
  const tool = showVisualTool(async () => ({ id: "v1", component: "widget" }));
  const args = { intent: "EMI calculator", kind: "widget" as const, data: "", origin: "memory" as const };
  const told = async (alone: boolean, spoken: boolean) => ((await tool.run({ ...args, alone }, { ...ctx, spoken })) as { note: string }).note;
  assert.match(await told(true, false), /Reply with nothing/);
  assert.match(await told(true, true), /one short line/, "someone listening never gets silence");
  assert.doesNotMatch(await told(false, false), /nothing/);
  for (const way of ["Words alone", "Words and a visual", "A visual alone"]) assert.ok(SYSTEM_PROMPT.includes(way));
});

test("an old chat's messages go along with the instructions, the latest ones first in line", () => {
  assert.equal(systemFor([]), SYSTEM_PROMPT);
  assert.match(systemFor([{ question: "Compare the plans", text: "Max is dearest." }, { question: "Draw it", text: "" }]), /User: Compare the plans\nYou: Max is dearest\.\n\nUser: Draw it\nYou: \(a visual, no words\)$/);
  const long = systemFor(Array.from({ length: 40 }, (_, i) => ({ question: `Q${i}`, text: "x".repeat(900) })));
  assert.ok(long.length < SYSTEM_PROMPT.length + 12_500);
  assert.match(long, /earlier messages left out/);
  assert.ok(long.includes("Q39") && !long.includes("Q1\n"));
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

test("saved conversations come back below zero, in order, with their own visuals", () => {
  const older = { entries: entriesFrom(turns, 100), items: [item("a", 1), item("b", 3)] };
  const newer = { entries: entriesFrom([turns[0]], 200), items: [item("c", 1)] };
  const { entries, items } = renumber([older, newer]);
  assert.deepEqual(entries.map((e) => e.talk), [100, 100, 200]);
  assert.ok(entries.every((e, i) => e.order < 0 && (i === 0 || e.order > entries[i - 1].order)));
  assert.deepEqual(items.map((it) => entries.indexOf(placesOf(it, entries).home!)), [0, 1, 2]);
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
  assert.equal((otherChart({ ...line, series: [line.series[0], line.series[0]] }) as any).look, "bars", "several lines become bars side by side");
});

test("tables sort by amount, not by spelling, with blanks last", () => {
  assert.deepEqual(["₹1,299", "(4.5)", "-8%", "2 lakh", "Rs 99", "none"].map(cellNumber), [1299, -4.5, -8, 200000, 99, null]);
  const rows = [["a", "₹1,299"], ["b", ""], ["c", "₹99"], ["d", "₹449"]];
  assert.deepEqual(sortRows(rows, 1, true, true), [0, 3, 2, 1]);
  assert.deepEqual(sortRows(rows, 1, true, false), [2, 3, 0, 1]);
});
