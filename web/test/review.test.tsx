import { test } from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import TableView from "../src/components/TableView.tsx";
import { filterModels, formatPrice, type ModelInfo } from "../src/settings-client.ts";
import { chartAsTable, xsOf } from "../src/spec-text.ts";
import { readSSE } from "../src/sse.ts";
import { VisualStore, fetchEnvelope } from "../src/store.ts";
import { visualizeText, type Meta } from "../src/text-client.ts";
import type { LineChart, Table } from "../src/visual-spec.gen.ts";

const lines = (...series: string[][]): LineChart => ({ component: "line_chart", title: "T", unit: null, look: "lines",
  series: series.map((xs, i) => ({ name: `S${i}`, points: xs.map((x, y) => ({ x, y })) })) });

test("the places along the bottom are in order whichever line brings them", () => {
  assert.deepEqual(xsOf(lines(["2026-01", "2026-03"], ["2026-02", "2026-03"])), ["2026-01", "2026-02", "2026-03"]);
  assert.deepEqual(xsOf(lines(["2026-01", "2026-04"], ["2026-02", "2026-03"])), ["2026-01", "2026-02", "2026-03", "2026-04"]);
  assert.deepEqual(xsOf(lines(["Mon", "Wed"], ["Tue", "Wed", "Thu"])), ["Mon", "Tue", "Wed", "Thu"]);
  assert.deepEqual(xsOf(lines(["b", "a"])), ["b", "a"]);
  assert.deepEqual(chartAsTable(lines(["2026-01", "2026-03"], ["2026-02", "2026-03"])).rows.map((r) => r[0]), ["2026-01", "2026-02", "2026-03"]);
});

test("a price that varies is neither negative nor the cheapest", () => {
  assert.equal(formatPrice(-1_000_000), "varies");
  assert.equal(formatPrice(0.0001), "<$0.001");
  const m = (id: string, p: number | null) => ({ id, name: id, price_in: p, price_out: p }) as ModelInfo;
  assert.deepEqual(filterModels([m("auto", -1_000_000), m("dear", 3), m("free", 0)], { sort: "price" }).map((x) => x.id), ["free", "dear", "auto"]);
});

test("an older full visual never replaces a newer one", async () => {
  const store = new VisualStore(() => assert.fail("no snapshot expected"));
  await store.receive({ type: "ui.render", visual_id: "v", seq: 5, spec: { n: 5 } });
  await store.receive({ type: "ui.render", visual_id: "v", seq: 2, spec: { n: 2 } });
  assert.deepEqual(store.get("v"), { spec: { n: 5 }, seq: 5, stale: false });
});

test("a part that can't be fetched is an error, not a visual", async () => {
  await assert.rejects(fetchEnvelope("/api/visuals/v/1", undefined, (async () => new Response('{"detail":"Not Found"}', { status: 404 })) as typeof fetch), /404/);
});

test("events are read with either kind of line ending, also when one is cut in two", async () => {
  const parts = ['event: meta\r\ndata: {"n":1}\r', '\n\r\ndata: {"n":2}\r\n\r', "\n", 'data: {"n":3}\n\n'];
  const body = new ReadableStream<Uint8Array>({ start(c) { for (const p of parts) c.enqueue(new TextEncoder().encode(p)); c.close(); } });
  const got = [];
  for await (const e of readSSE(body)) got.push(e);
  assert.deepEqual(got, [{ event: "meta", data: { n: 1 } }, { event: "message", data: { n: 2 } }, { event: "message", data: { n: 3 } }]);
});

test("the server's refusals are said in words", async () => {
  const said = async (status: number) => {
    const metas: Meta[] = [];
    await visualizeText("x", "auto", (m) => metas.push(m), undefined, (async () => new Response("", { status })) as typeof fetch);
    return (metas[0] as { message: string }).message;
  };
  assert.match(await said(429), /too many requests/);
  assert.match(await said(502), /can't be reached/);
});

test("two columns with one key keep their own cells, and dots are not a number", () => {
  const spec: Table = { component: "table", title: "T", columns: [{ key: "a", label: "Name" }, { key: "v", label: "Old" }, { key: "v", label: "New" }], rows: [["x", "...", "1,200"], ["y", ",", ".5"]] };
  const warned: unknown[] = [];
  const { error } = console;
  console.error = (...a) => warned.push(a);
  const html = renderToStaticMarkup(<TableView spec={spec} />);
  console.error = error;
  assert.deepEqual(warned, []);
  assert.equal((html.match(/<td class="num[ "]/g) ?? []).length, 2);
  assert.match(html, /<td>\.\.\.<\/td><td class="num barred"[^>]*>1,200<\/td>/);
});
