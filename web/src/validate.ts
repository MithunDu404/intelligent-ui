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

/** The lists of the visuals that take long to write, in the order they are written. */
const GROWS: Record<string, string[]> = { timeline: ["events"], drawing: ["parts"], animation: ["parts", "steps"], photos: ["photos"] };
/** A visual that is still being written, without the piece that is only half there. */
export function finishedSoFar(spec: unknown): unknown {
  const { component } = (spec ?? {}) as { component?: string };
  const lists = component && Object.hasOwn(GROWS, component) ? GROWS[component] : [];
  const now = lists.filter((l) => Array.isArray((spec as Record<string, unknown>)[l])).at(-1);
  if (!now) return spec;
  const whole: Record<string, unknown> = { ...(component === "animation" && { steps: [], loop: false }), ...(spec as object) };
  whole[now] = (whole[now] as unknown[]).slice(0, -1);
  return (whole[lists[0]] as unknown[]).length ? whole : spec;
}
