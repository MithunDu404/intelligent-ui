import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { prerenderToNodeStream } from "react-dom/static";
import { JSDOM } from "jsdom";
import { Chats } from "../src/Chats.tsx";
import { ownerOf, type Entry } from "../src/entries.ts";
import { backup, loadTalks, restore, saveTalks } from "../src/saved.ts";
import { searcher } from "../src/search.ts";
import { formatNumber, xsOf } from "../src/spec-text.ts";

const { window } = new JSDOM("", { url: "http://localhost" });
globalThis.localStorage = window.localStorage;
beforeEach(() => localStorage.clear());

const entry = (talk: number, question: string, more: Partial<Entry> = {}): Entry => ({ order: 1, talk, question, spoken: false, text: "", status: "", pending: false, stopped: false, ...more });
const put = (talk: number, question: string) => localStorage.setItem(`iui-talk-${talk}`, JSON.stringify({ entries: [entry(talk, question)], items: [] }));
const questions = () => loadTalks().entries.map((e) => e.question);

test("one damaged chat neither hides the others nor stops a copy", () => {
  put(1, "good");
  localStorage.setItem("iui-talk-2", "{");
  localStorage.setItem("iui-talk-3", JSON.stringify({ entries: [{ order: 1 }], items: [] }));
  assert.deepEqual(questions(), ["good"]);
  assert.equal(loadTalks().damaged, 2);
  assert.equal(backup().damaged, 2);
  assert.equal(JSON.parse(backup().text).talks.length, 1);
  assert.equal(localStorage.getItem("iui-talk-2"), "{");
});

test("a copy comes back once, beside what is here", () => {
  put(1, "first"); put(2, "second");
  const { text } = backup();
  assert.equal(restore(text), 0);
  localStorage.clear(); put(2, "another one with that time");
  assert.equal(restore(text), 2);
  assert.deepEqual(questions().sort(), ["another one with that time", "first", "second"]);
  assert.throws(() => restore("[]"), /isn't a copy of your chats/);
  assert.throws(() => restore('{"talks":[{"entries":[{}],"items":[]}]}'), /isn't a copy of your chats/);
});

test("a chat that found no room is tried again", () => {
  const at = { seen: new Map<number, string>(), written: new Map<number, string>() };
  const data = { entries: [entry(5, "big")], items: [] };
  const proto = Object.getPrototypeOf(localStorage); const real = proto.setItem;
  proto.setItem = () => { throw new Error("full"); };
  try { assert.throws(() => saveTalks(data, (i) => ownerOf(i, data.entries), at), /full/); } finally { proto.setItem = real; }
  saveTalks(data, (i) => ownerOf(i, data.entries), at);
  assert.deepEqual(questions(), ["big"]);
});

test("a chat goes by the name it was given", async () => {
  const none = () => {}; let out = "";
  const named = entry(1, "what is it", { name: "Trip to Goa" });
  for await (const c of (await prerenderToNodeStream(<Chats entries={[named]} items={[]} owner={() => undefined} open={1} answering={0} channels={[{ id: "", name: "Main" }]} channel="" channelOf={() => ""}
    onChannel={none} onNew={none} onOpen={none} onRename={none} onDelete={none} onClear={none} onSettings={none} onConnectors={none} onMemory={none} onHide={none} hideLabel="Hide" />)).prelude) out += c;
  assert.match(out, /Trip to Goa/);
  assert.match(out, /aria-label="Rename[^"]*Trip to Goa/);
  assert.ok(searcher("goa", [], () => undefined)(named));
});

test("a number that is none is never shown as zero, and grouped bars stay in date order", () => {
  assert.equal(formatNumber(Number.NaN), "NaN");
  const points = (...xs: string[]) => xs.map((x) => ({ x, y: 1 }));
  const bars = (a: string[], b: string[]) => ({ component: "line_chart", look: "grouped_bars", series: [{ name: "a", points: points(...a) }, { name: "b", points: points(...b) }] }) as unknown as Parameters<typeof xsOf>[0];
  assert.deepEqual(xsOf(bars(["2026-01", "2026-03"], ["2026-02"])), ["2026-01", "2026-02", "2026-03"]);
  assert.deepEqual(xsOf(bars(["2026-03", "2026-01"], ["2026-03", "2026-01"])), ["2026-03", "2026-01"]);
});
