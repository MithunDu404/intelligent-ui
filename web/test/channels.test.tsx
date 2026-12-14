import { afterEach, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { prerenderToNodeStream } from "react-dom/static";
import { aboutChannels, channelTools, Desk, type Handed } from "../src/channels.ts";
import { Chats } from "../src/Chats.tsx";
import { aboutApp, appTools, type Connector } from "../src/connectors.ts";
import type { Entry, Work } from "../src/entries.ts";
import { memoryTools, rememberedIn, type Note } from "../src/memory.ts";

const tool = (name: string, mode: "free" | "ask") => ({ name, agent_name: `shop__${name}`, title: name, about: `Does ${name}. `.repeat(30), reads: mode === "free", mode, takes: { type: "object", properties: { what: { type: "string" } } } });
const shop: Connector = { id: "shop", name: "Shop", url: "", has_key: false, on: true, about: "Prices are in rupees.", problem: null, signed_in: false, must_sign_in: false, signing_in: false,
  tools: [tool("find", "free"), tool("sell", "ask")] };

const real = globalThis.fetch;
type Say = { text: string } | { call: [string, object] };
let says: Say[]; let chats: { messages: { role: string; content: string }[]; tools?: unknown[] }[]; let calls: unknown[];
beforeEach(() => {
  says = []; chats = []; calls = [];
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    if (String(url).endsWith("/status")) return Response.json({ chat: true, stt: false, tts: false });
    const body = JSON.parse(init!.body as string);
    if (String(url).endsWith("/call")) { calls.push(body.args); return Response.json({ text: `${body.tool} ok` }); }
    chats.push(body);
    const next = says.shift()!;
    const delta = "text" in next ? { content: next.text } : { tool_calls: [{ index: 0, id: `c${chats.length}`, type: "function", function: { name: next.call[0], arguments: JSON.stringify(next.call[1]) } }] };
    return new Response(`data: ${JSON.stringify({ choices: [{ delta }] })}\n\ndata: [DONE]\n\n`, { headers: { "content-type": "text/event-stream" } });
  }) as typeof fetch;
});
afterEach(() => { globalThis.fetch = real; });

function aDesk(connectors = [shop]) {
  const works = new Map<number, Work>(); const handed: Handed[] = [];
  const desk = new Desk({ connectors: () => connectors, remembered: () => "REMEMBERED", work: (order, w) => { works.set(order, w); }, changed: () => {}, handed: (h) => { handed.push(h); }, failed: () => {} });
  return { desk, works, handed };
}
const on = () => new AbortController().signal;

test("a channel does a task with its own tools and reports back", async () => {
  const { desk, works, handed } = aDesk();
  says = [{ call: ["shop__find", { what: "pens" }] }, { text: "Pens: 12." }];
  assert.equal(await desk.hand("shop", "How many pens are left?", 1, on()), "Pens: 12.");
  assert.deepEqual(calls, [{ what: "pens" }]);
  assert.match(chats[0].messages[0].content, /the Shop channel[^]*Prices are in rupees[^]*REMEMBERED/);
  assert.deepEqual(works.get(1)!.did.map((d) => [d.what, d.state]), [["Shop: find (what: pens)", "done"]]);
  assert.deepEqual(handed.map((h) => [h.channel, h.task, h.result]), [["shop", "How many pens are left?", "Pens: 12."]]);
});

test("a yes from a button does it, and the channel's answer follows", async () => {
  const { desk, works, handed } = aDesk();
  says = [{ call: ["shop__sell", { what: "pen" }] }, { text: "May I?" }];
  assert.match(await desk.hand("shop", "Sell a pen", 1, on()), /Not done yet: it needs the user's yes/);
  assert.deepEqual(calls, []); assert.equal(handed.length, 0);
  assert.deepEqual(desk.asks().map((a) => [a.channel, a.order, a.what, a.details]), [["shop", 1, "Shop: sell (what: pen)", ["what: pen"]]]);
  says = [{ text: "Sold one pen." }];
  await desk.answer("shop", true);
  assert.deepEqual(calls, [{ what: "pen" }]);
  assert.deepEqual([desk.asks(), works.get(1)!.said, works.get(1)!.did.map((d) => [d.what, d.state])], [[], "Sold one pen.", [["Shop: sell (what: pen)", "done"]]]);
});

test("the model can never say yes for the user", async () => {
  const { desk, works } = aDesk();
  says = [{ call: ["shop__sell", { what: "pen" }] }, { text: "May I?" }];
  await desk.hand("shop", "Sell a pen", 1, on());
  await assert.rejects(desk.answer("shop", true, 1), /has not answered yet/);          // in the same reply
  assert.match(await desk.hand("shop", "Yes, sell it", 1, on()), /waits for the user's yes first/);
  says = [{ call: ["shop__sell", { what: "pen" }] }, { text: "May I?" }];
  assert.match(await desk.hand("shop", "Yes, sell it", 2, on()), /Not done yet/);       // a later task asks afresh
  assert.equal(works.get(1)!.did[0].state, "dropped");
  assert.deepEqual(calls, []);
  says = [{ text: "Sold." }];
  assert.equal(await desk.answer("shop", true, 3), "Sold.");                             // the user's next message
  assert.equal(calls.length, 1);
});

test("a no, or going on to something else, does nothing", async () => {
  const { desk, works } = aDesk();
  for (const order of [1, 5]) {
    says = [{ call: ["shop__sell", { what: "pen" }] }, { text: "May I?" }];
    await desk.hand("shop", "Sell a pen", order, on());
    if (order === 1) assert.match(await desk.answer("shop", false), /said no/);
    else { desk.drop(5); assert.equal(desk.asks().length, 1); desk.drop(6); }
    assert.equal(desk.asks().length, 0);
    assert.equal(works.get(order)!.did[0].state, "dropped");
  }
  assert.deepEqual(calls, []);
});

test("two tasks at once in one channel wait for each other, and another chat starts afresh", async () => {
  const { desk } = aDesk();
  says = [{ text: "One." }, { text: "Two." }];
  assert.deepEqual(await Promise.all([desk.hand("shop", "count zebras", 1, on()), desk.hand("shop", "second", 1, on())]), ["One.", "Two."]);
  assert.ok(JSON.stringify(chats[1]).includes("zebras"));   // it remembers the task before
  desk.reset();
  says = [{ text: "Three." }];
  await desk.hand("shop", "third", 2, on());
  assert.ok(!JSON.stringify(chats[2]).includes("zebras"));
});

test("what can't be done says why", async () => {
  await assert.rejects(aDesk([{ ...shop, on: false }]).desk.hand("shop", "x", 1, on()), /no channel shop/);
  await assert.rejects(aDesk([{ ...shop, must_sign_in: true }]).desk.hand("shop", "x", 1, on()), /sign in/);
  const stopped = new AbortController(); stopped.abort();
  await assert.rejects(aDesk().desk.hand("shop", "x", 1, stopped.signal), /stopped/);
});

test("Main pays a little for each app, not for all its tools", () => {
  const many = Array.from({ length: 5 }, (_, i): Connector => ({ ...shop, id: `shop${i}`, tools: Array.from({ length: 15 }, (_, n) => tool(`tool ${n}`, "free")) }));
  const main = JSON.stringify(channelTools(many, aDesk(many).desk, () => 1, () => undefined)).length + aboutChannels(many).length;
  const all = many.reduce((n, c) => n + JSON.stringify(appTools([c], () => {}, () => {})).length + aboutApp(c).length, 0);
  assert.ok(main < all / 8, `${main} of ${all}`);
  assert.equal(aboutChannels([{ ...shop, on: false }]), "");
  assert.deepEqual(channelTools([], aDesk().desk, () => 1, () => undefined), []);
});

const notes: Note[] = [{ id: 1, channel: "", text: "Short answers", at: 1 }, { id: 2, channel: "shop", text: "Closed on Sunday", at: 1 }];
test("a channel remembers what counts everywhere and its own, and Main only the first", async () => {
  assert.match(rememberedIn("shop", notes), /\[1\] Short answers\n\[2\] Closed on Sunday/);
  assert.doesNotMatch(rememberedIn("", notes), /Sunday/);
  assert.equal(rememberedIn("", []), "");
  assert.deepEqual(memoryTools("", [shop], [], () => {}).map((t) => t.name), ["remember"]);
  const sent: unknown[] = [];
  globalThis.fetch = (async (_: string, init: RequestInit) => { sent.push(JSON.parse(init.body as string)); return Response.json({ allowed: true, notes }); }) as typeof fetch;
  const [remember, forget] = memoryTools("shop", [shop], notes, () => {});
  const ctx = { spoken: false, signal: on() };
  await remember.run({ text: "a" }, ctx); await remember.run({ text: "b", where: "everywhere", replaces: 1 }, ctx);
  assert.deepEqual(sent, [{ text: "a", channel: "shop" }, { text: "b", channel: "", replaces: 1 }]);
  assert.equal(forget.label!({ id: 2 }, ""), "Forgot: Closed on Sunday");
});

test("the sidebar lists the chats of one channel", async () => {
  const entry = (talk: number, question: string, channel?: string): Entry => ({ order: talk, talk, question, spoken: false, text: "", status: "", pending: false, stopped: false, channel });
  const show = async (channel: string, channels = [{ id: "", name: "Main" }, { id: "shop", name: "Shop" }]) => {
    let out = ""; const none = () => {};
    for await (const c of (await prerenderToNodeStream(<Chats entries={[entry(1, "in main"), entry(2, "in shop", "shop")]} items={[]} owner={() => undefined} open={0} answering={0} channels={channels} channel={channel}
      channelOf={(e) => e.channel ?? ""} onChannel={none} onNew={none} onOpen={none} onRename={none} onDelete={none} onClear={none} onSettings={none} onConnectors={none} onMemory={none} onHide={none} hideLabel="Hide" />)).prelude) out += c;
    return out;
  };
  const main = await show(""); const other = await show("shop");
  assert.ok(main.includes("in main") && !main.includes("in shop") && other.includes("in shop") && !other.includes("in main"));
  assert.ok(main.includes("Channels") && !(await show("", [{ id: "", name: "Main" }])).includes("Channels"));
});
