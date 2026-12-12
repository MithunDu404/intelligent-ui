import { test } from "node:test";
import assert from "node:assert/strict";
import { parseBlock, readSSE } from "../src/sse.ts";
import { visualizeText, type Meta } from "../src/text-client.ts";

const enc = new TextEncoder();
function streamOf(...parts: string[]) {
  return new ReadableStream<Uint8Array>({ start(c) { for (const p of parts) c.enqueue(enc.encode(p)); c.close(); } });
}

test("SSE blocks split across chunks are reassembled", async () => {
  const body = streamOf('event: meta\ndata: {"type":"ses', 'sion"}\n\ndata: {"a":1}\n', "\n");
  const got = [];
  for await (const e of readSSE(body)) got.push(e);
  assert.deepEqual(got, [{ event: "meta", data: { type: "session" } }, { event: "message", data: { a: 1 } }]);
  assert.equal(parseBlock(": comment only"), null);
});

test("visualizeText feeds envelopes into the store and meta to the callback", async () => {
  const spec = { component: "table", title: "T", columns: [{ key: "a", label: "A" }], rows: [] as string[][] };
  const sse = [
    'event: meta\ndata: {"type":"session","token":"tok","mode":"demo"}\n\n',
    'event: meta\ndata: {"type":"picked","visual_id":"v1","component":"table"}\n\n',
    `data: ${JSON.stringify({ type: "ui.render", visual_id: "v1", seq: 1, spec })}\n\n`,
    `data: ${JSON.stringify({ type: "ui.patch", visual_id: "v1", seq: 2, ops: [{ op: "add", path: "/rows/-", value: ["x"] }] })}\n\n`,
    `data: ${JSON.stringify({ type: "ui.ref", visual_id: "v1", seq: 3, url: "/api/visuals/v1/3", bytes: 20000 })}\n\n`,
    'event: meta\ndata: {"type":"done","visual_id":"v1","seq":3}\n\n',
  ];
  const calls: { url: string; auth?: string }[] = [];
  const fakeFetch = (async (url: string, init?: RequestInit) => {
    calls.push({ url, auth: (init?.headers as Record<string, string> | undefined)?.Authorization });
    if (url === "/api/visualize") return new Response(streamOf(...sse), { status: 200 });
    return Response.json({ type: "ui.render", visual_id: "v1", seq: 3, spec: { ...spec, rows: [["x"], ["y"]] } });
  }) as typeof fetch;
  const metas: Meta[] = [];
  let seenEarly = false;
  const store = await visualizeText("compare", "auto", (m) => metas.push(m), (s) => { seenEarly = !s.get("v1"); }, fakeFetch);
  assert.ok(seenEarly, "onStore runs before any envelope");
  assert.deepEqual(metas.map((m) => m.type), ["session", "picked", "done"]);
  assert.deepEqual((store.get("v1")!.spec as typeof spec).rows, [["x"], ["y"]]);
  assert.equal(calls[1].auth, "Bearer tok");   // by-reference fetch carries the session token
});
