import { test } from "node:test";
import assert from "node:assert/strict";
import { VisualStore, type Envelope } from "../src/store.ts";
import { validateSpec } from "../src/validate.ts";

const render: Envelope = { type: "ui.render", visual_id: "v1", seq: 1,
  spec: { component: "bar_chart", title: "Sales", unit: null, bars: [] } };
const p = (seq: number, label: string): Envelope => ({ type: "ui.patch", visual_id: "v1", seq,
  ops: [{ op: "add", path: "/bars/-", value: { label, value: seq } }] });

test("patches apply in order and the result validates", async () => {
  const s = new VisualStore(() => assert.fail("no snapshot expected"));
  for (const e of [render, p(2, "Q1"), p(3, "Q2"), p(3, "Q2")]) await s.receive(e);  // last one is a duplicate
  const v = s.get("v1")!;
  assert.equal(v.seq, 3);
  assert.deepEqual((v.spec as any).bars.map((b: any) => b.label), ["Q1", "Q2"]);
  assert.equal(validateSpec(v.spec).ok, true);
});

test("a gap marks the visual stale and asks for a snapshot", async () => {
  const asked: string[] = [];
  const s = new VisualStore((id) => asked.push(id));
  await s.receive(render);
  await s.receive(p(3, "Q2"));           // seq 2 was lost
  assert.deepEqual(asked, ["v1"]);
  assert.equal(s.get("v1")!.stale, true);
  await s.receive(p(4, "Q3"));           // ignored while stale
  assert.equal((s.get("v1")!.spec as any).bars.length, 0);
  await s.receive({ ...render, seq: 4, spec: { ...(render as any).spec, bars: [{ label: "Q1", value: 1 }] } });
  assert.equal(s.get("v1")!.stale, false);
  await s.receive(p(5, "Q4"));
  assert.equal((s.get("v1")!.spec as any).bars.length, 2);
});

test("a bad op does not corrupt the spec", async () => {
  const asked: string[] = [];
  const s = new VisualStore((id) => asked.push(id));
  await s.receive(render);
  await s.receive({ type: "ui.patch", visual_id: "v1", seq: 2, ops: [{ op: "replace", path: "/nope/x", value: 1 }] });
  assert.deepEqual(asked, ["v1"]);
  assert.deepEqual((s.get("v1")!.spec as any).bars, []);
});

test("by-reference envelopes are fetched", async () => {
  const s = new VisualStore(() => {}, async () => render);
  await s.receive({ type: "ui.ref", visual_id: "v1", seq: 1, url: "https://api.example.test/v/1", bytes: 20000 });
  assert.equal(s.get("v1")!.seq, 1);
});

test("schema rejects extra keys and wrong types", () => {
  const r = validateSpec({ component: "bar_chart", title: "x", unit: null, bars: [{ label: "a", value: "3" }], colour: 1 });
  assert.equal(r.ok, false);
  if (!r.ok) console.log(r.errors);
});

test("a patch leaves what it doesn't touch as the same object", async () => {
  const s = new VisualStore(() => {});
  await s.receive({ type: "ui.render", visual_id: "v", seq: 1, spec: { component: "bar_chart", bars: [{ label: "a", value: 1 }, { label: "b" }], "x/y": {} } });
  const before = s.get("v")!.spec as any;
  await s.receive({ type: "ui.patch", visual_id: "v", seq: 2, ops: [{ op: "add", path: "/bars/1/value", value: 2 }, { op: "add", path: "/bars/2", value: { label: "c" } }, { op: "replace", path: "/x~1y", value: 1 }] });
  const after = s.get("v")!.spec as any;
  assert.deepEqual(after, { component: "bar_chart", bars: [{ label: "a", value: 1 }, { label: "b", value: 2 }, { label: "c" }], "x/y": 1 });
  assert.ok(after.bars[0] === before.bars[0] && before.bars.length === 2 && !("value" in before.bars[1]));
  await s.receive({ type: "ui.patch", visual_id: "v", seq: 3, ops: [{ op: "add", path: "/bars/9", value: {} }] });
  assert.ok(s.get("v")!.stale);
});
