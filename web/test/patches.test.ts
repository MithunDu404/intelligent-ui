import { test } from "node:test";
import assert from "node:assert/strict";
import { applied, type Envelope } from "../src/patches.ts";
import { validateSpec } from "../src/validate.ts";

const render: Envelope = { type: "ui.render", spec: { component: "bar_chart", title: "Sales", unit: null, bars: [] } };
const add = (label: string, value: number): Envelope => ({ type: "ui.patch", ops: [{ op: "add", path: "/bars/-", value: { label, value } }] });

test("patches apply in order and the result validates", () => {
  const spec = [render, add("Q1", 2), add("Q2", 3)].reduce<unknown>(applied, undefined);
  assert.deepEqual((spec as any).bars.map((b: any) => b.label), ["Q1", "Q2"]);
  assert.equal(validateSpec(spec).ok, true);
});

test("a bad op is an error and does not corrupt the spec", () => {
  const spec = applied(undefined, render);
  assert.throws(() => applied(spec, { type: "ui.patch", ops: [{ op: "replace", path: "/nope/x", value: 1 }] }), /nothing at/);
  assert.deepEqual((spec as any).bars, []);
});

test("schema rejects extra keys and wrong types", () => {
  assert.equal(validateSpec({ component: "bar_chart", title: "x", unit: null, bars: [{ label: "a", value: "3" }], colour: 1 }).ok, false);
});

test("a patch leaves what it doesn't touch as the same object", () => {
  const before: any = { component: "bar_chart", bars: [{ label: "a", value: 1 }, { label: "b" }], "x/y": {} };
  const after: any = applied(before, { type: "ui.patch", ops: [{ op: "add", path: "/bars/1/value", value: 2 }, { op: "add", path: "/bars/2", value: { label: "c" } }, { op: "replace", path: "/x~1y", value: 1 }] });
  assert.deepEqual(after, { component: "bar_chart", bars: [{ label: "a", value: 1 }, { label: "b", value: 2 }, { label: "c" }], "x/y": 1 });
  assert.ok(after.bars[0] === before.bars[0] && before.bars.length === 2 && !("value" in before.bars[1]));
  assert.throws(() => applied(after, { type: "ui.patch", ops: [{ op: "add", path: "/bars/9", value: {} }] }), /nothing at/);
});
