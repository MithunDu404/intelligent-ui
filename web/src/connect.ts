import { PipecatClient, RTVIEvent } from "@pipecat-ai/client-js";
import { VisualStore, type Envelope } from "./store.ts";

/** Wire the store to a Pipecat client. Server messages carry our envelopes in `data`.
 *  `token` is the session token the client joined the call with; by-reference specs
 *  are fetched with it, because the server only serves them to the same session. */
export function connectVisuals(client: PipecatClient, token: string): VisualStore {
  const store = new VisualStore(
    (visualId) => client.sendClientMessage("ui.snapshot_request", { visual_id: visualId }),
    async (url) => (await fetch(url, { headers: { Authorization: `Bearer ${token}` } })).json(),
  );
  client.on(RTVIEvent.ServerMessage, (data: unknown) => {
    const env = data as Envelope;
    if (typeof env?.type === "string" && env.type.startsWith("ui.")) void store.receive(env);
  });
  return store;
}

/** Report what the user did with a visual, so the voice agent can talk about it. */
export function sendVisualEvent(client: PipecatClient, visualId: string, name: string, payload: unknown) {
  client.sendUIEvent(name, { visual_id: visualId, ...((payload as object) ?? {}) });
}
