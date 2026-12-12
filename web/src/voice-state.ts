/** What the voice session is doing, as the user should see it. Pure, so it can be tested without a call. */
export type VoicePhase = "off" | "connecting" | "listening" | "hearing" | "thinking" | "speaking";

export type VoiceSignal =
  | "connect" | "ready" | "disconnected"
  | "userStarted" | "userStopped"
  | "llmStarted" | "botStarted" | "botStopped" | "botInterrupted";

export function nextPhase(phase: VoicePhase, s: VoiceSignal): VoicePhase {
  switch (s) {
    case "connect": return "connecting";
    case "disconnected": return "off";
    case "ready": return phase === "connecting" ? "listening" : phase;
  }
  if (phase === "off" || phase === "connecting") return phase;   // ignore stray events
  switch (s) {
    case "userStarted": return "hearing";                         // barge-in wins over speaking
    case "userStopped": return phase === "hearing" ? "thinking" : phase;
    case "llmStarted": return phase === "speaking" ? phase : "thinking";
    case "botStarted": return "speaking";
    case "botStopped": case "botInterrupted": return phase === "speaking" ? "listening" : phase;
  }
  return phase;
}

export const PHASE_TEXT: Record<VoicePhase, string> = {
  off: "Voice is off",
  connecting: "Connecting to the voice bot…",
  listening: "Listening. Ask something out loud.",
  hearing: "Hearing you…",
  thinking: "Thinking…",
  speaking: "Speaking. Talk over it any time to interrupt.",
};
