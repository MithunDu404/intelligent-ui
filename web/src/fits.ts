import whole from "./visual_spec.schema.json" with { type: "json" };

/** The part of JSON Schema that Pydantic writes for our models. test/fits.test.ts holds it against Ajv, and notices a keyword that is new. */
export interface Schema {
  type?: string; const?: unknown; enum?: unknown[]; anyOf?: Schema[]; $ref?: string;
  properties?: Record<string, Schema>; required?: string[]; items?: Schema;
}
const defs = whole.$defs as Record<string, Schema>;
const named = (ref: string) => defs[ref.slice("#/$defs/".length)];
const kinds = new Map((whole.anyOf as Schema[]).map(({ $ref }) => [named($ref!).properties!.component.const as string, named($ref!)]));

const OF_TYPE: Record<string, (v: unknown) => boolean> = {
  string: (v) => typeof v === "string", number: Number.isFinite, integer: Number.isInteger, boolean: (v) => typeof v === "boolean", null: (v) => v === null,
  array: Array.isArray, object: (v) => !!v && typeof v === "object" && !Array.isArray(v),
};
/** Objects that were looked at before. A visual that grows keeps its earlier pieces, so only the new ones are checked. */
const passed = new WeakMap<object, Schema>();

/** Where a value doesn't fit, or null when it does. */
function misfit(schema: Schema, value: unknown, at: string): string | null {
  if (schema.$ref) return misfit(named(schema.$ref), value, at);
  if (schema.anyOf) return schema.anyOf.some((one) => misfit(one, value, at) === null) ? null : `${at || "/"} fits none of its forms`;
  if (schema.type && !OF_TYPE[schema.type](value)) return `${at || "/"} must be ${schema.type}`;
  if (schema.const !== undefined && value !== schema.const) return `${at} must be ${schema.const}`;
  if (schema.enum && !schema.enum.includes(value)) return `${at} must be one of ${schema.enum.join(", ")}`;
  if (schema.items) {
    for (const [i, item] of (value as unknown[]).entries()) { const why = misfit(schema.items, item, `${at}/${i}`); if (why) return why; }
    return null;
  }
  if (!schema.properties) return null;
  const has = value as Record<string, unknown>;
  if (passed.get(has) === schema) return null;
  for (const key of schema.required ?? []) if (!Object.hasOwn(has, key)) return `${at}/${key} is missing`;
  for (const key of Object.keys(has)) {
    if (!Object.hasOwn(schema.properties, key)) return `${at}/${key} is not known`;
    const why = misfit(schema.properties[key], has[key], `${at}/${key}`);
    if (why) return why;
  }
  passed.set(has, schema);
  return null;
}

export function misfitOf(spec: unknown): string | null {
  const schema = kinds.get((spec as { component?: string } | null | undefined)?.component ?? "");
  return schema ? misfit(schema, spec, "") : "/component is not known";
}
