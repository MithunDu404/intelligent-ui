/** The two changes the server sends (server/schemas/streamer.py), as in RFC 6902. */
interface Operation { op: "add" | "replace"; path: string; value: unknown }

/** Puts a value in, copying only what it changes. The rest stays the same object, so what is drawn from it needn't be worked out again. */
function put(doc: unknown, [key, ...deeper]: string[], { op, path, value }: Operation): unknown {
  if (key === undefined) return value;
  const list = Array.isArray(doc);
  if (!doc || typeof doc !== "object") throw new Error(`there is nothing at ${path}`);
  const at = !list ? key.replace(/~1/g, "/").replace(/~0/g, "~") : key === "-" ? doc.length : Number(key);
  const here = Object.hasOwn(doc, at);
  if (!here && (deeper.length || op === "replace" || (list && at !== doc.length))) throw new Error(`there is nothing at ${path}`);
  const next = deeper.length ? put((doc as Record<string, unknown>)[at], deeper, { op, path, value }) : value;
  if (!list) return { ...doc, [at]: next };
  const i = at as number;
  return [...doc.slice(0, i), next, ...doc.slice(op === "add" && !deeper.length ? i : i + 1)];
}

/** One event of a visual being written: its start, or what changes in it. */
export type Envelope = { type: "ui.render"; spec: unknown } | { type: "ui.patch"; ops: Operation[] };

export const applied = (spec: unknown, env: Envelope): unknown => (env.type === "ui.render" ? env.spec
  : env.ops.reduce((doc, op) => put(doc, op.path.split("/").slice(1), op), spec));
