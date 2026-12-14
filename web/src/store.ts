import jsonpatch, { type Operation } from "fast-json-patch";
// fast-json-patch ships CommonJS to Node; the default import works in Node and in bundlers.
const { applyPatch, deepClone } = jsonpatch;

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
      // validate=true makes a bad op throw instead of corrupting the spec
      const next = applyPatch(deepClone(cur.spec), env.ops, true, false).newDocument;
      this.set(env.visual_id, { spec: next, seq: env.seq, stale: false });
    } catch {
      this.set(env.visual_id, { ...cur, stale: true });
      this.requestSnapshot(env.visual_id);
    }
  }

  private set(id: string, v: VisualState) { this.visuals.set(id, v); this.emit(id); }
  private emit(id: string) { for (const l of this.listeners) l(id, this.visuals.get(id)); }
}
