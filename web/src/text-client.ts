import { readSSE } from "./sse.ts";
import { applied, type Envelope } from "./patches.ts";
import type { VisualSpec } from "./visual-spec.gen.ts";

export type Meta =
  | { type: "picked"; visual_id: string; component: string }
  | { type: "done" }
  | { type: "none"; reason: string }
  | { type: "error"; message: string };

/** The most text the server takes in one go. */
export const MAX_TEXT = 20000;

export type KindHint = "auto" | "chart" | "widget" | VisualSpec["component"];

/** Asks the server for a visual for any text. `onSpec` gets it as it grows; which kind it is and how it ended go to `onMeta`. */
export async function visualizeText(ask: { text: string; kind: KindHint; data?: string; simple?: boolean }, onMeta: (m: Meta) => void, onSpec: (spec: unknown) => void,
  signal?: AbortSignal, fetchImpl: typeof fetch = fetch): Promise<void> {
  const { text, kind, data = "", simple = false } = ask;
  const res = await fetchImpl("/api/visualize", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text, kind_hint: kind, data, simple }),
    signal,
  });
  if (!res.ok || !res.body) {
    let message = `the server answered ${res.status}`;
    if (res.status === 402) message = "this server reached its AI budget";
    if (res.status === 422) message = "the text is empty or longer than 20,000 characters";
    if (res.status === 429) message = "too many requests in one minute. Wait a moment";
    if (res.status === 404 || res.status === 502 || res.status === 504) message = "the server can't be reached";
    return onMeta({ type: "error", message });
  }
  let spec: unknown;
  for await (const { event, data } of readSSE(res.body)) {
    if (event === "meta") onMeta(data as Meta);
    else onSpec(spec = applied(spec, data as Envelope));
  }
}
