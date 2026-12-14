import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import Ajv from "ajv";
import { misfitOf, type Schema } from "../src/fits.ts";

const schema = JSON.parse(readFileSync(new URL("../src/visual_spec.schema.json", import.meta.url), "utf8"));
const ajv = new Ajv.default({ strict: false }).compile(schema);
const KNOWN = ["type", "const", "enum", "anyOf", "$ref", "properties", "required", "items", "title", "description", "additionalProperties", "default"];

let seed = 7;
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const pick = <T,>(list: T[]): T => list[Math.floor(random() * list.length)];
const named = (s: Schema): Schema => (s.$ref ? schema.$defs[s.$ref.split("/").at(-1)!] : s);
/** A value that fits, with one chance in `odds` at each step of something that doesn't. */
function made(given: Schema, odds: number): unknown {
  const s = named(given);
  if (random() * odds < 1) return pick<unknown>([null, "x", 4.5, true, [], {}, [1], undefined]);
  if (s.anyOf) return made(pick(s.anyOf), odds);
  if (s.const !== undefined) return s.const;
  if (s.enum) return pick(s.enum);
  if (s.items) return Array.from({ length: Math.floor(random() * 4) }, () => made(s.items!, odds));
  if (s.properties) {
    const out = Object.fromEntries(Object.entries(s.properties).filter(([key]) => s.required?.includes(key) ? random() * odds >= 0.5 : random() < 0.5).map(([key, of]) => [key, made(of, odds)]));
    return random() * odds < 0.5 ? { ...out, extra: 1 } : out;
  }
  return { string: "a", number: 2.5, integer: 3, boolean: false, null: null }[s.type!];
}

test("our own check of a visual says the same as Ajv", () => {
  const seen = { yes: 0, no: 0 };
  for (let i = 0; i < 12_000; i++) {
    const value = JSON.parse(JSON.stringify(made(pick(schema.anyOf as Schema[]), i % 2 ? 60 : 1e9)) ?? "null");
    const fits = ajv(value);
    seen[fits ? "yes" : "no"]++;
    assert.equal(misfitOf(value) === null, fits, JSON.stringify(value));
  }
  assert.ok(seen.yes > 3000 && seen.no > 1000, JSON.stringify(seen));
});

test("the schema uses nothing our own check doesn't know", () => {
  const look = (s: Record<string, unknown>) => {
    for (const key of Object.keys(s)) assert.ok(KNOWN.includes(key) || key === "$defs", key);
    for (const inner of [...Object.values({ ...s.properties as object, ...s.$defs as object }), ...(s.anyOf as [] ?? []), ...(s.items ? [s.items] : [])]) look(inner as Record<string, unknown>);
  };
  look(schema);
});
