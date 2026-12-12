import Ajv from "ajv";
import schema from "./visual_spec.schema.json" with { type: "json" };
import type { VisualSpec } from "./visual-spec.gen.ts";

// The same JSON Schema the server validates with. allErrors helps the repair prompt.
const ajv = new Ajv.default({ allErrors: true, strict: false });
const check = ajv.compile<VisualSpec>(schema);

export function validateSpec(spec: unknown): { ok: true; spec: VisualSpec } | { ok: false; errors: string[] } {
  if (check(spec)) return { ok: true, spec };
  return { ok: false, errors: (check.errors ?? []).map((e) => `${e.instancePath || "/"} ${e.message}`) };
}
