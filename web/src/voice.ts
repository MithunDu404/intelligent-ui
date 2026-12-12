import { PipecatClient, RTVIEvent } from "@pipecat-ai/client-js";
import { SmallWebRTCTransport } from "@pipecat-ai/small-webrtc-transport";
import { connectVisuals } from "./connect.ts";
import type { VisualStore } from "./store.ts";
import type { VoiceSignal } from "./voice-state.ts";

export interface VoiceHandlers {
  signal: (s: VoiceSignal) => void;
  transcript: (who: "you" | "bot", text: string, final: boolean) => void;
  level: (who: "you" | "bot", level: number) => void;
  error: (message: string) => void;
}

/** Start a voice session with the Pipecat bot (server/bot.py) through its dev runner.
 *  Visuals arrive as RTVI server messages and land in the returned store. */
export async function startVoice(h: VoiceHandlers): Promise<{ client: PipecatClient; store: VisualStore }> {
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
  client.on(RTVIEvent.BotReady, () => h.signal("ready"));
  client.on(RTVIEvent.Disconnected, () => h.signal("disconnected"));
  client.on(RTVIEvent.UserStartedSpeaking, () => h.signal("userStarted"));
  client.on(RTVIEvent.UserStoppedSpeaking, () => h.signal("userStopped"));
  client.on(RTVIEvent.BotLlmStarted, () => h.signal("llmStarted"));
  client.on(RTVIEvent.BotStartedSpeaking, () => h.signal("botStarted"));
  client.on(RTVIEvent.BotStoppedSpeaking, () => h.signal("botStopped"));
  client.on(RTVIEvent.BotInterrupted, () => h.signal("botInterrupted"));
  client.on(RTVIEvent.UserTranscript, (d) => h.transcript("you", d.text, !!(d as { final?: boolean }).final));
  client.on(RTVIEvent.BotOutput, (d) => h.transcript("bot", d.text, true));
  client.on(RTVIEvent.LocalAudioLevel, (l) => h.level("you", l));
  client.on(RTVIEvent.RemoteAudioLevel, (l) => h.level("bot", l));
  client.on(RTVIEvent.Error, (e) => h.error(String((e as { data?: { message?: string } })?.data?.message ?? "voice error")));
  h.signal("connect");
  await client.startBotAndConnect({ endpoint: "/start" });
  return { client, store };
}
