// Generate TypeScript types from the shared JSON Schema (run in CI after the Python export).
import { compile } from "json-schema-to-typescript";
import { copyFileSync, readFileSync, writeFileSync } from "node:fs";

const SRC = "../schemas/visual_spec.schema.json";
copyFileSync(SRC, "src/visual_spec.schema.json");   // validate.ts checks specs against this copy
const schema = JSON.parse(readFileSync(SRC, "utf8"));
// Pydantic puts a "title" on every property; drop those so the output has no Title1, Title2... aliases.
for (const def of Object.values(schema.$defs ?? {}))
  for (const prop of Object.values(def.properties ?? {})) delete prop.title;

const ts = await compile(schema, "VisualSpec", {
  bannerComment: "/* Generated from schemas/visual_spec.schema.json. Do not edit. */",
  additionalProperties: false,
});
writeFileSync("src/visual-spec.gen.ts", ts);
console.log("wrote src/visual-spec.gen.ts");
