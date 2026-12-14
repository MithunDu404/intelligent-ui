/** The two changes the server sends (server/schemas/streamer.py), as in RFC 6902. */
export interface Operation { op: "add" | "replace"; path: string; value: unknown }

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

export type Envelope =
  | { type: "ui.render"; visual_id: string; seq: number; spec: unknown }
  | { type: "ui.patch"; visual_id: string; seq: number; ops: Operation[] }
  | { type: "ui.ref"; visual_id: string; seq: number; url: string; bytes: number }
  | { type: "ui.remove"; visual_id: string; seq: number };

export async function fetchEnvelope(url: string, init?: RequestInit, fetchImpl: typeof fetch = fetch): Promise<Envelope> {
  const res = await fetchImpl(url, init);
  if (!res.ok) throw new Error(`a part of the visual couldn't be fetched, ${res.status}`);
  return res.json();
}

export interface VisualState { spec: unknown; seq: number; stale: boolean }
type Listener = (id: string, v: VisualState | undefined) => void;

/** Holds every visual on screen. Applies patches in order; on a gap it marks the
 *  visual stale and asks the server for a fresh snapshot instead of guessing. */
export class VisualStore {
  private visuals = new Map<string, VisualState>();
  private listeners = new Set<Listener>();

  private requestSnapshot: (visualId: string) => void;
  private fetchRef: (url: string) => Promise<Envelope>;

  constructor(
    requestSnapshot: (visualId: string) => void,
    fetchRef: (url: string) => Promise<Envelope> = (url) => fetchEnvelope(url),
  ) {
    this.requestSnapshot = requestSnapshot;
    this.fetchRef = fetchRef;
  }

  get(id: string) { return this.visuals.get(id); }
  subscribe(fn: Listener) { this.listeners.add(fn); return () => this.listeners.delete(fn); }

  async receive(env: Envelope): Promise<void> {
    if (env.type === "ui.ref") return this.receive(await this.fetchRef(env.url));
    const cur = this.visuals.get(env.visual_id);

    if (env.type === "ui.render") {                       // full spec: taken unless a newer one is here
      if (cur && env.seq < cur.seq) return;
      this.set(env.visual_id, { spec: env.spec, seq: env.seq, stale: false });
      return;
    }
    if (env.type === "ui.remove") { this.visuals.delete(env.visual_id); this.emit(env.visual_id); return; }

    // ui.patch
    if (!cur || cur.stale) return;                         // waiting for a snapshot
    if (env.seq <= cur.seq) return;                        // duplicate or old: ignore
    if (env.seq !== cur.seq + 1) {                         // gap: stop and resync
      this.set(env.visual_id, { ...cur, stale: true });
      this.requestSnapshot(env.visual_id);
      return;
    }
    try {
      const next = env.ops.reduce((doc, op) => put(doc, op.path.split("/").slice(1), op), cur.spec);
      this.set(env.visual_id, { spec: next, seq: env.seq, stale: false });
    } catch {
      this.set(env.visual_id, { ...cur, stale: true });
      this.requestSnapshot(env.visual_id);
    }
  }

  private set(id: string, v: VisualState) { this.visuals.set(id, v); this.emit(id); }
  private emit(id: string) { for (const l of this.listeners) l(id, this.visuals.get(id)); }
}
