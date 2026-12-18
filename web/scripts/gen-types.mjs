// Generate TypeScript types from the shared JSON Schema (run in CI after the Python export).
import { compile } from "json-schema-to-typescript";
import { readFileSync, writeFileSync } from "node:fs";

const schema = JSON.parse(readFileSync("src/visual_spec.schema.json", "utf8"));
// Pydantic puts a "title" on every property; drop those so the output has no Title1, Title2... aliases.
for (const def of Object.values(schema.$defs ?? {}))
  for (const prop of Object.values(def.properties ?? {})) delete prop.title;

const ts = await compile(schema, "VisualSpec", {
  bannerComment: "/* Generated from visual_spec.schema.json. Do not edit. */",
  additionalProperties: false,
});
writeFileSync("src/visual-spec.gen.ts", ts);
console.log("wrote src/visual-spec.gen.ts");
