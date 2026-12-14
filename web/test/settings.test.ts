import { test } from "node:test";
import assert from "node:assert/strict";
import { filterModels, formatPrice, formatContext, isModelId, defaultThinking, saveSettings, getModels,
  type ModelInfo, type Pick } from "../src/settings-client.ts";

const m = (id: string, name: string, p: [number | null, number | null], extra: Partial<ModelInfo> = {}): ModelInfo =>
  ({ id, name, context: 128000, price_in: p[0], price_out: p[1], tools: true, structured: true, levels: [], default_level: null, badge: null, ...extra });
const list = [
  m("anthropic/claude-haiku-5.5", "Claude Haiku 5.5", [0.1, 0.5], { badge: "Recommended", context: 200000 }),
  m("meta-llama/llama-4-scout:free", "Llama 4 Scout (free)", [0, 0], { structured: false }),
  m("zeta/big", "Zeta Big", [3, 15], { tools: false, context: 1000000 }),
];

test("search matches every word in the id or name", () => {
  assert.deepEqual(filterModels(list, { query: "llama free" }).map((x) => x.id), ["meta-llama/llama-4-scout:free"]);
  assert.deepEqual(filterModels(list, { query: "ANTHROPIC" }).map((x) => x.id), ["anthropic/claude-haiku-5.5"]);
  assert.equal(filterModels(list, { query: "nothing-like-this" }).length, 0);
});

test("the capability filter keeps only models that can do the job", () => {
  assert.deepEqual(filterModels(list, { needs: "tools" }).map((x) => x.id), ["anthropic/claude-haiku-5.5", "meta-llama/llama-4-scout:free"]);
  assert.deepEqual(filterModels(list, { needs: "structured" }).map((x) => x.id), ["anthropic/claude-haiku-5.5", "zeta/big"]);
});

test("sorting keeps the server's order for picks, or sorts by price, name or context", () => {
  assert.deepEqual(filterModels(list, {}).map((x) => x.id), list.map((x) => x.id));
  assert.equal(filterModels(list, { sort: "price" })[0].id, "meta-llama/llama-4-scout:free");
  assert.equal(filterModels(list, { sort: "context" })[0].id, "zeta/big");
  assert.equal(filterModels(list, { sort: "name" })[0].id, "anthropic/claude-haiku-5.5");
  assert.deepEqual(list.map((x) => x.id)[0], "anthropic/claude-haiku-5.5");   // input not mutated
});

test("prices and context read naturally", () => {
  assert.equal(formatPrice(0), "free");
  assert.equal(formatPrice(0.1), "$0.10");
  assert.equal(formatPrice(0.036), "$0.036");
  assert.equal(formatPrice(10), "$10.00");
  assert.equal(formatPrice(null), "?");
  assert.equal(formatContext(200000), "200K");
  assert.equal(formatContext(1000000), "1M");
  assert.equal(formatContext(null), "");
});

test("model ids are checked before they're saved", () => {
  for (const ok of ["anthropic/claude-haiku-5.5", "meta-llama/llama-4-scout:free", "z-ai/glm-5.3-flash"]) assert.ok(isModelId(ok), ok);
  for (const bad of ["", "gpt-4", "openai/", "a/b c", "../x/y", "openai/gpt 6"]) assert.ok(!isModelId(bad), bad);
});

test("our picks start with the thinking we recommend, anything else with the model's default", () => {
  const picks = [{ id: "anthropic/claude-haiku-5.5", thinking: "off" }] as Pick[];
  assert.equal(defaultThinking("anthropic/claude-haiku-5.5", picks), "off");
  assert.equal(defaultThinking("zeta/big", picks), "auto");
});

test("save sends only the roles that changed, and surfaces the server's reason on failure", async () => {
  let sent: RequestInit | undefined;
  const ok = (async (_u: string, init?: RequestInit) => { sent = init; return new Response("{}", { status: 200 }); }) as typeof fetch;
  await saveSettings({ voice: { model: "openai/gpt-6-luna", thinking: "off" } }, ok);
  assert.equal(sent?.method, "PUT");
  assert.deepEqual(JSON.parse(String(sent?.body)), { voice: { model: "openai/gpt-6-luna", thinking: "off" } });

  const forbidden = (async () => new Response(JSON.stringify({ detail: "Settings can only be changed from the computer running the server." }), { status: 403 })) as typeof fetch;
  await assert.rejects(saveSettings({}, forbidden), /computer running the server/);
  let url = "";
  await getModels(true, (async (u: string) => { url = u; return new Response('{"models":[],"source":"offline"}'); }) as typeof fetch);
  assert.equal(url, "/api/models?refresh=1");
});
