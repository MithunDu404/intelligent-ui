import { readSSE } from "./sse.ts";
import { VisualStore, fetchEnvelope, type Envelope } from "./store.ts";
import type { VisualSpec } from "./visual-spec.gen.ts";

export type Meta =
  | { type: "session"; token: string; mode: "openrouter" | "demo" }
  | { type: "picked"; visual_id: string; component: string }
  | { type: "done"; visual_id: string; seq: number }
  | { type: "none"; reason: string }
  | { type: "error"; message: string };

/** The most text the server takes in one go. */
export const MAX_TEXT = 20000;

export type KindHint = "auto" | "chart" | "widget" | VisualSpec["component"];

/** Ask the server for a visual for any text. Envelopes go into the store exactly as they
 *  would from the voice bot; meta events (which component, done, errors) go to onMeta. */
export async function visualizeText(text: string, kindHint: KindHint, onMeta: (m: Meta) => void,
                                    onStore: (s: VisualStore) => void = () => {},
                                    fetchImpl: typeof fetch = fetch, signal?: AbortSignal, data = "", simple = false): Promise<VisualStore> {
  let token = "";
  const store = new VisualStore(
    () => {},   // the text path has no back channel; a gap just leaves the visual stale
    (url) => fetchEnvelope(url, { headers: { Authorization: `Bearer ${token}` }, signal }, fetchImpl),
  );
  onStore(store);   // subscribe before the first envelope arrives
  const res = await fetchImpl("/api/visualize", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text, kind_hint: kindHint, data, simple }),
    signal,
  });
  if (!res.ok || !res.body) {
    let message = `the server answered ${res.status}`;
    if (res.status === 402) message = "this server reached its AI budget";
    if (res.status === 422) message = "the text is empty or longer than 20,000 characters";
    if (res.status === 429) message = "too many requests in one minute. Wait a moment";
    if (res.status === 404 || res.status === 502 || res.status === 504) message = "the server can't be reached";
    onMeta({ type: "error", message });
    return store;
  }
  for await (const { event, data } of readSSE(res.body)) {
    if (event === "meta") {
      const m = data as Meta;
      if (m.type === "session") token = m.token;
      onMeta(m);
    } else {
      await store.receive(data as Envelope);
    }
  }
  return store;
}
