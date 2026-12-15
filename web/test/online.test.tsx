import { afterEach, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { keysHeader, ours, sendSignedIn } from "../src/api-fetch.ts";
import { loadTalks } from "../src/saved.ts";
import { keep, serverToken } from "../src/session.ts";
import { saveKey } from "../src/settings-client.ts";
import { browserKeys, keepKey, mine, setSpace } from "../src/space.ts";

const { window } = new JSDOM("", { url: "https://iui.example" });
globalThis.localStorage = window.localStorage;
globalThis.window = window as unknown as Window & typeof globalThis;
beforeEach(() => localStorage.clear());
afterEach(() => setSpace(""));

const jwt = (iat: number, exp: number, sub = "u1") => `h.${btoa(JSON.stringify({ iat, exp, sub }))}.s`;

test("only requests to our own server past the sign-in get the sign-in and keys", () => {
  const at = "https://iui.example";
  assert.equal(ours("/api/settings", at), true);
  assert.equal(ours("/api/voice-agent/chat", at), true);
  assert.equal(ours("/api/auth/get-session", at), false);
  assert.equal(ours("https://openrouter.ai/api/v1/models", at), false);
  assert.equal(ours("https://evil.example/api/settings", at), false);
  assert.equal(ours("/assets/x.js", at), false);
});

test("keys travel as base64 of JSON the server can read, also with letters beyond ASCII", () => {
  assert.equal(keysHeader({}), null);
  const sent = keysHeader({ openrouter: "sk-or-1", wikimedia: "रवि@example.com" })!;
  const back = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(sent), (c) => c.charCodeAt(0))));
  assert.deepEqual(back, { openrouter: "sk-or-1", wikimedia: "रवि@example.com" });
});

test("each account keeps its chats and keys under its own names", () => {
  assert.equal(mine("iui-talk-"), "iui-talk-");
  localStorage.setItem("iui-talk-1", JSON.stringify({ entries: [{ order: 1, question: "home", talk: 1 }], items: [] }));
  setSpace("u1");
  assert.equal(mine("iui-talk-"), "iui-u1-talk-");
  assert.equal(loadTalks().entries.length, 0);
  keepKey("openrouter", "sk-or-mine");
  setSpace("u2");
  assert.deepEqual(browserKeys(), {});
  setSpace("u1");
  assert.deepEqual(browserKeys(), { openrouter: "sk-or-mine" });
  keepKey("openrouter", null);
  assert.deepEqual(browserKeys(), {});
});

test("a key is kept in the browser only after the server took it", async () => {
  setSpace("u1");
  const refused = async () => new Response(JSON.stringify({ detail: "OpenRouter refused this key" }), { status: 400 });
  await assert.rejects(saveKey("openrouter", "sk-or-bad", refused as typeof fetch, true), /refused/);
  assert.deepEqual(browserKeys(), {});
  const took = async () => new Response(JSON.stringify({ keys: {}, checked: true }), { status: 200 });
  await saveKey("openrouter", " sk-or-good ", took as typeof fetch, true);
  assert.deepEqual(browserKeys(), { openrouter: "sk-or-good" });
});

test("the token is renewed a minute before it runs out, by the device's own clock", async () => {
  const now = 1_000_000;
  keep(jwt(5000, 5900), now);
  assert.match(await serverToken(now + 800_000), /^h\./);
  let asked = 0;
  const fresh = jwt(6000, 6900);
  globalThis.fetch = (async () => {
    asked++;
    return new Response(JSON.stringify({ user: { id: "u1", email: "a@b.co" } }), { headers: { "set-auth-jwt": fresh } });
  }) as typeof fetch;
  assert.equal(await serverToken(now + 850_000), fresh);
  assert.equal(asked, 1);
});

test("requests to our server carry the sign-in and this browser's keys; others carry nothing", async () => {
  setSpace("u1");
  keepKey("openrouter", "sk-or-mine");
  keep(jwt(Date.now() / 1000, Date.now() / 1000 + 900));
  const seen: [string, Headers][] = [];
  const page = { location: { origin: "https://iui.example" }, fetch: async (input: RequestInfo | URL, init?: RequestInit) => {
    seen.push([String(input), new Headers(init?.headers)]);
    return new Response("{}");
  } } as unknown as Window & typeof globalThis;
  page.fetch.bind = () => page.fetch;
  sendSignedIn(page);
  await page.fetch("/api/settings", { headers: { accept: "application/json" } });
  await page.fetch("https://openrouter.ai/api/v1/models");
  assert.match(seen[0][1].get("authorization")!, /^Bearer h\./);
  assert.ok(seen[0][1].get("x-iui-keys"));
  assert.equal(seen[0][1].get("accept"), "application/json");
  assert.equal(seen[1][1].get("authorization"), null);
});
