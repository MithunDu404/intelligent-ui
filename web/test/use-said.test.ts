import assert from "node:assert/strict";
import { test } from "node:test";
import type { AnySpec } from "../src/spec-text.ts";
import { placesIn } from "../src/use-said.ts";

const bars = (unit: string | null, ...values: [string, number][]) => [{ id: "a", spec: { component: "bar_chart", title: "T", unit, bars: values.map(([label, value]) => ({ label, value })) } as unknown as AnySpec }];
const read = (text: string, visuals: ReturnType<typeof bars>) => placesIn(text, visuals).sort((a, b) => a.from - b.from).map((p) => `${text.slice(p.from, p.to)}>${p.part}`);

test("a number or a name in the words finds its bar", () => {
  assert.deepEqual(read("From 120 in Jul to 1,390.", bars(null, ["Jul", 120], ["Nov", 1390])), ["120>Jul", "Jul>Jul", "1,390>Nov"]);
});

test("a number two bars share, a percentage of something else and part of a longer word find nothing", () => {
  assert.deepEqual(read("Both are 5. It grew 120%. Julie has 1200 and 3.120.", bars(null, ["Jul", 120], ["Aug", 5], ["Sep", 5])), []);
  assert.deepEqual(read("It is 12% now.", bars("%", ["Rent", 12])), ["12>Rent"]);
});

test("Hindi names are found whole", () => {
  assert.deepEqual(read("दिल्ली में 40, दिल्लीवाले नहीं", bars(null, ["दिल्ली", 40])), ["दिल्ली>दिल्ली", "40>दिल्ली"]);
});
