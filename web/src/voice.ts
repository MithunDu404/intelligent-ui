import { PipecatClient, RTVIEvent } from "@pipecat-ai/client-js";
import { SmallWebRTCTransport } from "@pipecat-ai/small-webrtc-transport";
import { connectVisuals } from "./connect.ts";
import type { VisualStore } from "./store.ts";

/** Start a voice session with the Pipecat bot (server/bot.py) through its dev runner.
 *  Visuals arrive as RTVI server messages and land in the returned store. */
export async function startVoice(): Promise<{ client: PipecatClient; store: VisualStore }> {
  const client = new PipecatClient({ transport: new SmallWebRTCTransport(), enableMic: true, enableCam: false });
  const store = connectVisuals(client, "");
  client.on(RTVIEvent.TrackStarted, (track, participant) => {
    if (participant?.local || track.kind !== "audio") return;
    let audio = document.getElementById("bot-audio") as HTMLAudioElement | null;
    if (!audio) {
      audio = Object.assign(document.createElement("audio"), { id: "bot-audio", autoplay: true });
      document.body.appendChild(audio);
    }
    audio.srcObject = new MediaStream([track]);
  });
  await client.startBotAndConnect({ endpoint: "/start" });
  return { client, store };
}
