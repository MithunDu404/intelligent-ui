import { afterEach, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { prerenderToNodeStream } from "react-dom/static";
import { aboutChannels, channelTools, Desk, now, type Handed, type Task } from "../src/channels.ts";
import { Chats } from "../src/Chats.tsx";
import { aboutApp, appTools, type Connector } from "../src/connectors.ts";
import type { Entry, Work } from "../src/entries.ts";
import { memoryTools, rememberedIn, type Note } from "../src/memory.ts";

const tool = (name: string, mode: "free" | "ask") => ({ name, agent_name: `shop__${name}`, title: name, about: `Does ${name}. `.repeat(30), reads: mode === "free", mode, takes: { type: "object", properties: { what: { type: "string" } } } });
const shop: Connector = { id: "shop", name: "Shop", url: "", has_key: false, on: true, about: "Prices are in rupees.", problem: null, signed_in: false, must_sign_in: false, signing_in: false,
  tools: [tool("find", "free"), tool("sell", "ask")] };

const real = globalThis.fetch;
type Say = { text: string } | { call: [string, object] } | { calls: [string, object][] } | { down: string };
let says: Say[]; let answers: object[]; let chats: { messages: { role: string; content: string }[]; tools?: unknown[] }[]; let calls: unknown[];
beforeEach(() => {
  says = []; answers = []; chats = []; calls = [];
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    if (String(url).endsWith("/status")) return Response.json({ chat: true, stt: false, tts: false });
    const body = JSON.parse(init!.body as string);
    if (String(url).endsWith("/call")) { calls.push(body.args); return Response.json(answers.shift() ?? { text: `${body.tool} ok` }); }
    chats.push(body);
    const next = says.shift()!;
    if ("down" in next) return Response.json({ error: { message: next.down } }, { status: 400 });
    const delta = "text" in next ? { content: next.text }
      : { tool_calls: ("calls" in next ? next.calls : [next.call]).map(([name, args], index) => ({ index, id: `c${chats.length}-${index}`, type: "function", function: { name, arguments: JSON.stringify(args) } })) };
    return new Response(`data: ${JSON.stringify({ choices: [{ delta }] })}\n\ndata: [DONE]\n\n`, { headers: { "content-type": "text/event-stream" } });
  }) as typeof fetch;
});
afterEach(() => { globalThis.fetch = real; });

function aDesk(connectors = [shop], words = "THE USER'S WORDS") {
  const works = new Map<number, Work>(); const handed: Handed[] = [];
  const desk = new Desk({ connectors: () => connectors, remembered: () => "REMEMBERED", work: (order, w) => { works.set(order, w); }, changed: () => {}, handed: (h) => { handed.push(h); }, failed: () => {},
    words: () => words, settled: (call, result) => { settled.push([call, result]); } });
  const settled: [string, string][] = [];
  return { desk, works, handed, settled };
}
const on = () => new AbortController().signal;
const give = (desk: Desk, task: string, order: number, more: Partial<Task> = {}) => desk.hand({ channel: "shop", task, order, signal: on(), call: `call${order}`, ...more });

test("a channel does a task with its own tools and reports back", async () => {
  const { desk, works, handed } = aDesk();
  says = [{ call: ["shop__find", { what: "pens" }] }, { text: "Pens: 12." }];
  assert.deepEqual(await give(desk, "How many pens are left?", 1), { report: "Pens: 12." });
  assert.ok(JSON.stringify(chats[0]).includes("THE USER'S WORDS"));
  assert.deepEqual(calls, [{ what: "pens" }]);
  assert.match(chats[0].messages[0].content, /the Shop channel[^]*Prices are in rupees[^]*REMEMBERED/);
  assert.deepEqual(works.get(1)!.did.map((d) => [d.what, d.state]), [["Shop: find (what: pens)", "done"]]);
  assert.deepEqual(handed.map((h) => [h.channel, h.task, h.result]), [["shop", "How many pens are left?", "Pens: 12."]]);
});

test("a yes from a button does it, and the channel's answer follows", async () => {
  const { desk, works, handed } = aDesk();
  says = [{ call: ["shop__sell", { what: "pen" }] }, { text: "May I?" }];
  const waits = await give(desk, "Sell a pen", 1);
  assert.deepEqual([waits.waiting, /needs the user's yes/.test(waits.report), chats.length], [true, true, 1]);   // the page asks, so the model need not
  assert.deepEqual(calls, []); assert.equal(handed.length, 0);
  assert.deepEqual(desk.asks().map((a) => [a.channel, a.order, a.actions.map((x) => [x.title, x.details])]), [["shop", 1, [["Shop: sell", ["What: pen"]]]]]);
  says = [{ text: "Sold one pen." }];
  await desk.answer("shop", true);
  assert.deepEqual(calls, [{ what: "pen" }]);
  assert.deepEqual([desk.asks(), works.get(1)!.said, works.get(1)!.did.map((d) => [d.what, d.state])], [[], "Sold one pen.", [["Shop: sell (what: pen)", "done"]]]);
});

test("asking whether it was done never does it twice", async () => {
  const atOnce = { ...shop, tools: [tool("sell", "free")].map((t) => ({ ...t, reads: false })) };
  const { desk } = aDesk([atOnce], "Did you sell it?");
  says = [{ call: ["shop__sell", { what: "pen" }] }, { text: "Sold one pen. It has been marked as sold." }];
  await give(desk, "Sell a pen", 1);
  says = [{ text: "I've sold the pen." }];
  assert.deepEqual(await give(desk, "Was the pen sold?", 2), { report: "I've sold the pen." });
  assert.deepEqual([says.length, calls.length], [0, 1]);
  const other = aDesk([atOnce]);   // not a question: asked once more, with what was done already
  says = [{ call: ["shop__sell", { what: "pen" }] }, { text: "Sold." }];
  await give(other.desk, "Sell a pen", 1);
  says = [{ text: "I've sold the cup." }, { text: "It was not sold." }];
  await give(other.desk, "Sell a cup", 2);
  assert.match(JSON.stringify(chats.at(-1)!.messages), /never do these a second time:.*Shop: sell \(what: pen\)/);
});

test("the model can never say yes for the user", async () => {
  const { desk, works } = aDesk();
  says = [{ call: ["shop__sell", { what: "pen" }] }, { text: "May I?" }];
  await give(desk, "Sell a pen", 1);
  await assert.rejects(desk.answer("shop", true, 1), /has not answered yet/);          // in the same reply
  await assert.rejects(give(desk, "Yes, sell it", 1), /waits for the user's yes first/);
  says = [{ call: ["shop__sell", { what: "pen" }] }, { text: "May I?" }];
  assert.ok((await give(desk, "Yes, sell it", 2)).waiting);       // a later task asks afresh
  assert.equal(works.get(1)!.did[0].state, "dropped");
  assert.deepEqual(calls, []);
  says = [{ text: "Sold." }];
  assert.deepEqual(await desk.answer("shop", true, 3), { report: "Sold.", happened: ["Done: Shop: sell (what: pen). The app answered: sell ok"] });                             // the user's next message
  assert.equal(calls.length, 1);
});

test("a no, or going on to something else, does nothing", async () => {
  const { desk, works } = aDesk();
  for (const order of [1, 5]) {
    says = [{ call: ["shop__sell", { what: "pen" }] }, { text: "May I?" }];
    await give(desk, "Sell a pen", order);
    if (order === 1) assert.match((await desk.answer("shop", false)).report, /said no/);
    else { await desk.drop(5); assert.equal(desk.asks().length, 1); await desk.drop(6); }
    assert.equal(desk.asks().length, 0);
    assert.equal(works.get(order)!.did[0].state, "dropped");
  }
  assert.deepEqual(calls, []);
});

test("two tasks at once in one channel wait for each other, and another chat starts afresh", async () => {
  const { desk } = aDesk();
  says = [{ text: "One." }, { text: "Two." }];
  assert.deepEqual((await Promise.all([give(desk, "count zebras", 1), give(desk, "second", 1)])).map((r) => r.report), ["One.", "Two."]);
  assert.ok(JSON.stringify(chats[1]).includes("zebras"));   // it remembers the task before
  desk.reset();
  says = [{ text: "Three." }];
  await give(desk, "third", 2);
  assert.ok(!JSON.stringify(chats[2]).includes("zebras"));
});

test("what can't be done says why", async () => {
  await assert.rejects(give(aDesk([{ ...shop, on: false }]).desk, "x", 1), /no channel shop/);
  await assert.rejects(give(aDesk([{ ...shop, must_sign_in: true }]).desk, "x", 1), /sign in/);
  const stopped = new AbortController(); stopped.abort();
  await assert.rejects(give(aDesk().desk, "x", 1, { signal: stopped.signal }), /stopped/);
});

test("Main pays a little for each app, not for all its tools", () => {
  const many = Array.from({ length: 5 }, (_, i): Connector => ({ ...shop, id: `shop${i}`, tools: Array.from({ length: 15 }, (_, n) => tool(`tool ${n}`, "free")) }));
  const main = JSON.stringify(channelTools(many, aDesk(many).desk, () => 1, () => undefined)).length + aboutChannels(many).length;
  const all = many.reduce((n, c) => n + JSON.stringify(appTools([c], () => {}, () => {})).length + aboutApp(c).length, 0);
  assert.ok(main < all / 8, `${main} of ${all}`);
  assert.equal(aboutChannels([{ ...shop, on: false }]), "");
  assert.deepEqual(channelTools([], aDesk().desk, () => 1, () => undefined), []);
});

test("a message that is only a yes does what waits, whatever the model would say", async () => {
  const { desk, works, settled } = aDesk();
  says = [{ call: ["shop__sell", { what: "pen" }] }];
  await give(desk, "Sell a pen", 1);
  assert.equal(await desk.hear("yes", 1), "");                 // not in the same reply
  assert.equal(await desk.hear("yes, but two of them", 2), "");
  assert.deepEqual(calls, []);
  says = [{ text: "Sold one pen." }];
  assert.match(await desk.hear("haan kar do", 2), /passed on already[^]*Sold one pen/);
  assert.deepEqual([calls.length, desk.asks().length, desk.changed(2), works.get(2)!.did[0].got], [1, 0, true, "sell ok"]);
  assert.match(settled.at(-1)!.join(), /^call1,[^]*Sold one pen/);
  says = [{ call: ["shop__sell", { what: "cap" }] }];
  await give(desk, "Sell a cap", 3);
  assert.match(await desk.hear("no", 4), /said no/);
  assert.equal(calls.length, 1);
});

test("several things at once wait for one yes, and what failed is said", async () => {
  const { desk } = aDesk();
  says = [{ calls: [["shop__sell", { what: "pen" }], ["shop__sell", { what: "cap" }], ["shop__sell", { what: "ink" }]] }];
  await give(desk, "Sell three things", 1);
  assert.equal(desk.asks()[0].actions.length, 3);
  says = [{ text: "All three are sold." }];
  answers = [{ text: "sold pen" }, { error: "No caps left." }, { text: "Already sold.", undone: true }];
  const { happened } = await desk.answer("shop", true);
  assert.deepEqual(happened!.map((h) => h.split(":")[0]), ["Done", "Failed", "Failed"]);
  assert.match(happened!.join("\n"), /No caps left[^]*did not do it. It says: Already sold/);
});

test("a channel that says it did something without doing it has to do it", async () => {
  const { desk } = aDesk();
  says = [{ text: "I've sold the pen." }, { text: "The sale has been saved." }];
  await give(desk, "Sell a pen", 1);
  assert.equal(chats.length, 2);
  assert.ok(JSON.stringify(chats[1]).includes("no tool did it"));
  assert.ok(!desk.changed(1));
});

test("an answer that breaks off still says what was done before", async () => {
  const { desk } = aDesk([{ ...shop, tools: [tool("find", "free"), { ...tool("sell", "ask"), mode: "free" }] }]);
  says = [{ call: ["shop__sell", { what: "pen" }] }, { down: "No credit." }];
  await assert.rejects(give(desk, "Sell a pen", 1), /No credit[^]*before that:\nDone: Shop: sell/);
  says = [{ call: ["shop__sell", { what: "pen" }] }, { text: "" }];
  assert.match((await give(desk, "Sell a pen", 2)).report, /^Done: Shop: sell/);
  says = [{ text: "" }];
  await assert.rejects(give(desk, "Sell a pen", 3), /gave no answer/);
});

test("Main ends where a channel waits, shows a direct answer as it is, and can go on after a yes", async () => {
  const [hand] = channelTools([shop], aDesk().desk, () => 1, () => undefined);
  const typed = { spoken: false, signal: on() };
  const [waiting, plain] = [{ report: "r", waiting: true as const }, { report: "Pens: 12." }];
  assert.deepEqual([hand.last!({}, waiting, typed), hand.last!({}, waiting, { ...typed, spoken: true }), hand.last!({}, plain, typed), hand.last!({ direct: true }, plain, typed), hand.last!({ direct: true, more: true }, plain, typed)],
    [true, false, false, true, false]);
  assert.deepEqual([hand.reply!({ direct: true }, plain, "en"), hand.reply!({ direct: true }, waiting, "en"), hand.reply!({}, plain, "en")], ["Pens: 12.", undefined, undefined]);
  const { desk } = aDesk();
  says = [{ call: ["shop__sell", { what: "pen" }] }];
  await give(desk, "Sell a pen", 1, { more: true });
  says = [{ text: "Sold." }];
  assert.ok((await desk.answer("shop", true)).more);
});

test("the time is given in words and as tools want it", () => {
  assert.match(now(new Date(2026, 0, 5, 9, 3)), /January 5, 2026.*\(2026-01-05, time zone \S+\)/);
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
      channelOf={(e) => e.channel ?? ""} onChannel={none} onNew={none} onOpen={none} onSoon={none} onRename={none} onDelete={none} onSettings={none} onHide={none} hideLabel="Hide" />)).prelude) out += c;
    return out;
  };
  const main = await show(""); const other = await show("shop");
  assert.ok(main.includes("in main") && !main.includes("in shop") && other.includes("in shop") && !other.includes("in main"));
  assert.ok(main.includes("Channels") && !(await show("", [{ id: "", name: "Main" }])).includes("Channels"));
});
