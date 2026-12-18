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

test("visualizeText hands over the visual as it grows, and meta to the callback", async () => {
  const spec = { component: "table", title: "T", columns: [{ key: "a", label: "A" }], rows: [] as string[][] };
  const sse = [
    'event: meta\ndata: {"type":"picked","visual_id":"v1","component":"table"}\n\n',
    `data: ${JSON.stringify({ type: "ui.render", spec })}\n\n`,
    `data: ${JSON.stringify({ type: "ui.patch", ops: [{ op: "add", path: "/rows/-", value: ["x"] }] })}\n\n`,
    'event: meta\ndata: {"type":"done"}\n\n',
  ];
  const sent: unknown[] = [];
  const fakeFetch = (async (_url: string, init?: RequestInit) => { sent.push(JSON.parse(String(init?.body))); return new Response(streamOf(...sse)); }) as typeof fetch;
  const metas: Meta[] = [];
  const specs: unknown[] = [];
  await visualizeText({ text: "compare", kind: "auto" }, (m) => metas.push(m), (s) => specs.push(s), undefined, fakeFetch);
  assert.deepEqual(sent, [{ text: "compare", kind_hint: "auto", data: "", simple: false }]);
  assert.deepEqual(metas.map((m) => m.type), ["picked", "done"]);
  assert.deepEqual(specs, [spec, { ...spec, rows: [["x"]] }]);
});
