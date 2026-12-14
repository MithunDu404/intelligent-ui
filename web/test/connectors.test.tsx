import { test } from "node:test";
import assert from "node:assert/strict";
import { prerenderToNodeStream } from "react-dom/static";
import { VoiceAgent, type Turn } from "voice-agent";
import { systemFor, SYSTEM_PROMPT } from "../src/agent.ts";
import { aboutApps, appTools, detailsOf, type Connector } from "../src/connectors.ts";
import { entriesFrom } from "../src/entries.ts";
import { TurnView, unchanged, type Doing, type TurnProps } from "../src/Turn.tsx";

const tool = (name: string, mode: "free" | "ask" | "off") => ({ name, agent_name: `expenses__${name}`, title: name.replace("_", " "), about: `Does ${name}.`, reads: mode === "free", mode,
  takes: { type: "object", properties: { what: { type: "string" } } } });
const expenses: Connector = { id: "expenses", name: "Expenses", url: "https://x.test/mcp", has_key: true, on: true, about: "Amounts are in rupees.", problem: null,
  signed_in: false, must_sign_in: false, signing_in: false, tools: [tool("find_it", "free"), tool("add_it", "ask"), tool("wipe", "off")] };
const none = () => {};
const ctx = { spoken: false, signal: new AbortController().signal };

test("the agent gets the tools that are on, and only those that change something ask first", () => {
  const tools = appTools([expenses, { ...expenses, id: "b", on: false }], none, none);
  assert.deepEqual(tools.map((t) => [t.name, !!t.confirm]), [["expenses__find_it", false], ["expenses__add_it", true]]);
  let seen: string[] = [];
  const [, add] = appTools([expenses], (d) => { seen = d; }, none);
  const long = "x".repeat(500);
  const question = (add.confirm as (a: object) => string)({ what: long });
  assert.ok(question.length < 200 && question.endsWith("?"));
  assert.deepEqual(seen, [`what: ${long}`]);   // the user sees all of it
});

test("what would be done is written out in full", () => {
  assert.deepEqual(detailsOf({ entries: [{ what: "chai", tags: ["a", "b"] }, { what: "bus" }], due_date: "2026-12-20", paid: false }),
    ["entries 1: what: chai, tags: a; b", "entries 2: what: bus", "due date: 2026-12-20", "paid: false"]);
});

test("a tool's answer reaches the agent, and its refusal is an error", async () => {
  const real = globalThis.fetch;
  let failed = 0;
  let reply: Response;
  const asked: unknown[] = [];
  globalThis.fetch = (async (url: string, init: RequestInit) => { asked.push([url, JSON.parse(init.body as string)]); return reply; }) as typeof fetch;
  try {
    const [find] = appTools([expenses], none, () => { failed++; });
    reply = Response.json({ text: "chai 20" });
    assert.equal(await find.run({ what: "chai" }, ctx), "chai 20");
    assert.deepEqual(asked, [["/api/connectors/expenses/call", { tool: "find_it", args: { what: "chai" } }]]);
    reply = Response.json({ error: "No such entry." });
    await assert.rejects(async () => find.run({}, ctx), /No such entry/);
    reply = Response.json({ detail: "Expenses can't be reached." }, { status: 502 });
    await assert.rejects(async () => find.run({}, ctx), /can't be reached/);
    assert.equal(failed, 2);
  } finally { globalThis.fetch = real; }
});

test("the agent is told about the apps only when there are some", () => {
  assert.equal(aboutApps([{ ...expenses, on: false }]), "");
  assert.equal(systemFor([], ""), SYSTEM_PROMPT);
  const told = systemFor([{ question: "Hi", text: "Hello" }], aboutApps([{ ...expenses, must_sign_in: true }]));
  assert.match(told, /Expenses \(tools start with expenses__\)\. It does not work until[^]*<app_notes>Amounts are in rupees\.<\/app_notes>[^]*User: Hi/);
});

const turns: Turn[] = [
  { id: 1, role: "user", text: "Add chai" },
  { id: 2, role: "assistant", text: "Shall I?", steps: [
    { id: 3, tool: "expenses__find_it", label: "expenses  find it failed: No such entry.", ok: false, status: "failed" },
    { id: 4, tool: "show_visual", label: "Showing a table", ok: true, status: "done" },
    { id: 5, tool: "expenses__add_it", label: "Expenses: add it (chai)?", ok: false, status: "waiting" }] },
];
const act = new Proxy({} as Doing, { get: () => () => () => {} });
async function html(entry: TurnProps["entry"], over: Partial<TurnProps> = {}) {
  let out = "";
  for await (const chunk of (await prerenderToNodeStream(<TurnView entry={entry} visuals={[]} moved={[]} movedTo={[]} removed={[]} said={new Set()} act={act} {...over} />)).prelude) out += chunk;
  return out.replace(/<!-- -->/g, "");
}

test("a reply shows what was done in apps, and asks with every detail", async () => {
  const [entry] = entriesFrom(turns);
  assert.deepEqual(entry.did?.map((d) => [d.state, d.what]), [["failed", "Expenses: find it failed: No such entry."], ["waiting", "Expenses: add it (chai)"]]);
  const asking = await html(entry, { asking: 5, details: ["what: chai", "amount: 20"] });
  assert.match(asking, /Expenses: add it<.*what: chai.*amount: 20.*Yes, do it.*No/);
  const later = await html(entry);
  assert.match(later, /Not done: Expenses: add it/);
  assert.doesNotMatch(later, /Yes, do it/);
});

test("saying yes and then doing it show as one step", () => {
  const [entry] = entriesFrom([turns[0], { ...turns[1], steps: [{ ...turns[1].steps![2], label: "Confirmed: Expenses: add it (chai)?", ok: true, status: "done" }] },
    { id: 6, role: "assistant", text: "Added.", steps: [{ id: 7, tool: "expenses__add_it", label: "Expenses: add it (chai)", ok: true, status: "done" }] }]);
  assert.deepEqual(entry.did?.map((d) => d.what), ["Expenses: add it (chai)"]);
  assert.equal(entry.text, "Shall I?\n\nAdded.");
});

test("a reply is drawn again only when its steps change", () => {
  const props = (): TurnProps => ({ entry: entriesFrom(turns)[0], visuals: [], moved: [], movedTo: [], removed: [], said: saidNone, act });
  const saidNone = new Set<number>();
  assert.ok(unchanged(props(), props()));
  const other = props();
  other.entry.did![1].state = "done";
  assert.ok(!unchanged(props(), other));
});

test("the kit takes these tools", () => {
  assert.ok(new VoiceAgent({ system: "s", tools: appTools([expenses], none, none) }));
});
