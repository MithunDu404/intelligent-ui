import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type RefObject } from "react";
import { LONG_PASTE, sizeOf, type Attached } from "./attach.ts";
import { appendSpoken, type VoicePhase } from "voice-agent";
import { VoiceNotice, useDictation, useServerAbilities, type UseVoiceAgent } from "voice-agent/react";
import type { Draft } from "./draft.ts";
import { langOf } from "./entries.ts";
import { Icon, IconButton } from "./icons.tsx";
import { Light } from "./Light.tsx";
import { MAX_TEXT } from "./text-client.ts";
import { VoiceLine } from "./VoiceLine.tsx";

const HEARING_KEY = "Deepgram or Google AI Studio";
const ONE_LINE = 52;   // pixels, with its padding
const PHASE_TEXT: Record<VoicePhase, string> = {
  off: "",
  starting: "Starting the microphone",
  listening: "Listening",
  hearing: "Hearing you",
  thinking: "Thinking",
  speaking: "Speaking. Talk to interrupt",
  muted: "Microphone off",
  error: "Voice stopped",
};

/** The text box, dictation and the live conversation, in one place. */
export function Composer({ agent, draft, onTyped, onSend, onStop, onSettings, working, input, start, note, last, hint, file, onFiles, onPaste, onDropFile }: {
  agent: UseVoiceAgent; draft: Draft; onTyped: () => void; onSend: (text: string) => void; onStop: () => void; onSettings: () => void;
  working: boolean; input: RefObject<HTMLTextAreaElement | null>; start: boolean; note: string; last?: string; hint: string;
  file: Attached | null; onFiles: (files: FileList) => void; onPaste: (text: string) => void; onDropFile: () => void;
}) {
  const text = useSyncExternalStore(draft.subscribe, draft.get, draft.get);
  const onText = (t: string) => { draft.set(t); onTyped(); };
  const { phase, on, heard, muted } = agent;
  const server = useServerAbilities();
  const chooser = useRef<HTMLInputElement>(null);
  const [needs, setNeeds] = useState("");
  const [tall, setTall] = useState(false);   // more than one line, which then gets the whole width
  const [quietForTyping, setQuietForTyping] = useState(false);
  const dictation = useDictation((words) => onText(appendSpoken(text, words)));
  const dictating = dictation.state !== "off";

  useEffect(() => {
    const el = input.current; if (!el || CSS.supports("field-sizing", "content")) return;
    const fit = () => { el.style.height = "auto"; el.style.height = `${el.scrollHeight}px`; };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [text, start, on, input]);
  useLayoutEffect(() => {
    const el = input.current;
    if (!el || !text) { setTall(false); return; }
    const box = el.parentElement;
    const had = box?.classList.contains("box-tall");
    if (had) box!.classList.remove("box-tall");
    const prev = el.style.height;
    if (!CSS.supports("field-sizing", "content")) el.style.height = "auto";
    const needsTall = el.scrollHeight > ONE_LINE;
    if (!CSS.supports("field-sizing", "content")) el.style.height = prev;
    if (had) box!.classList.add("box-tall");
    setTall(needsTall);
  }, [text, input]);
  useEffect(() => setNeeds(""), [text, working]);

  // Keys are loud, so the microphone is off while you type in a live conversation, and on again once you send.
  const { setMuted, paused } = agent;
  useEffect(() => {
    if (!quietForTyping || text.trim()) return;
    setQuietForTyping(false);
    if (on && !paused) setMuted(false);
  }, [quietForTyping, text, on, paused, setMuted]);
  function type(t: string) {
    if (on && !muted && t.trim()) { setMuted(true); setQuietForTyping(true); }
    onText(t);
  }

  function withKeys(names: string[], what: string, go: () => void) {
    const missing = server ? names.filter((n) => !(n === "OpenRouter" ? server.chat : server.stt)) : [];
    setNeeds(missing.length ? `To ${what}, add your ${missing.join(" key and your ")} key in Settings.` : "");
    if (!missing.length) go();
  }
  const talk = () => withKeys(server?.live ? [] : ["OpenRouter", HEARING_KEY], "talk", () => { dictation.stop(); void agent.startVoice(); });
  const dictate = () => (dictating ? dictation.stop() : withKeys([HEARING_KEY], "dictate", () => { void dictation.start(); input.current?.focus({ preventScroll: true }); }));

  function send() {
    const all = appendSpoken(text, dictation.interim);
    if (all.trim().length > MAX_TEXT) return;
    if (dictating) dictation.stop();
    onSend(all);
  }

  const busy = working || phase === "speaking";
  const filled = !!(text.trim() || dictation.interim || file);
  const over = text.trim().length - MAX_TEXT;
  const problem = agent.error || dictation.error;
  const notice = problem || needs || note || (agent.pausedForQuiet ? "The microphone paused itself after a long quiet." : "");
  const hearing = on ? heard : dictation.interim;

  return (
    <form className={`composer voice-${dictating ? "hearing" : phase}${start ? " composer-start" : ""}${on || dictating ? " composer-voice" : ""}${working ? " composer-busy" : ""}`} onSubmit={(e) => { e.preventDefault(); send(); }}>
      {(on || dictating) && (
        <p className="say">
          <span className="say-phase" role="status">
            {on ? (quietForTyping && phase === "muted" ? "Microphone off while you type" : PHASE_TEXT[phase])
              : dictation.state === "starting" ? PHASE_TEXT.starting : "Writing down what you say"}</span>
          {hearing && <span className="say-heard" lang={langOf(hearing)}><span>{hearing}</span></span>}
        </p>
      )}
      {on && server && !server.tts && !server.live && <p className="quiet small">Answers are shown, not spoken. <button type="button" className="link" onClick={onSettings}>Add your Sarvam key</button> to hear them.</p>}
      {on && (
        <VoiceNotice reconnecting={agent.reconnecting} pauseSoon={agent.pauseSoon} onKeepListening={agent.keepListening}
          paused={agent.paused} deviceChanged={agent.deviceChanged} onResume={() => agent.pause(false)} />
      )}
      {notice && (
        <p className={problem ? "problem" : "quiet"} role={problem ? "alert" : "status"}>
          {notice}{/Settings\.$/.test(notice) && <> <button type="button" className="link" onClick={onSettings}>Open Settings</button></>}{agent.voiceOff && <> <button type="button" className="link" onClick={agent.agent.session.retryVoice}>Try again</button></>}
        </p>
      )}
      {file && (
        <p className="attached"><Icon name="clip" size={16} /><b title={sizeOf(file)}>{file.name}</b>
          <IconButton icon="close" size={16} label={`Take ${file.name} off`} title="Take it off" onClick={() => { onDropFile(); input.current?.focus(); }} /></p>
      )}
      <Light on={start || filled || working} fast={working}>
        <div className={`box${tall || on ? " box-tall" : ""}`} onClick={(e) => { if (!(e.target as HTMLElement).closest("button, textarea")) input.current?.focus(); }}>
          <VoiceLine agent={agent} />
          <label htmlFor="prompt" className="sr-only">Your question</label>
          <textarea id="prompt" ref={input} value={text} rows={1} enterKeyHint="send" lang={langOf(text)}
            placeholder={file ? "Ask about it" : on ? "Or type" : hint}
            onChange={(e) => type(e.target.value)}
            onPaste={(e) => {
              const pasted = e.clipboardData.getData("text/plain");
              if (e.clipboardData.files.length) { e.preventDefault(); onFiles(e.clipboardData.files); }
              else if (pasted.length > LONG_PASTE) { e.preventDefault(); onPaste(pasted); }
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); }
              if (e.key === "ArrowUp" && !text && last) { e.preventDefault(); onText(last); }
            }} />
          {!dictating && <button type="button" className="round round-plain box-clip" onClick={() => chooser.current!.click()} aria-label="Add a file" title="Add a text file, such as a .csv"><Icon name="clip" size={18} /></button>}
          <input ref={chooser} type="file" hidden accept=".csv,.tsv,.txt,.md,.json,.log,text/*" onChange={(e) => { if (e.target.files?.length) onFiles(e.target.files); e.target.value = ""; }} />
          <div className="box-acts">
            {on ? <>
              <button type="button" className={`round ${muted ? "round-muted" : "round-plain"}`} onClick={() => agent.setMuted(!muted)} aria-pressed={muted} aria-label="Mute" title={muted ? "Unmute" : "Mute"}><Icon name={muted ? "micOff" : "mic"} size={18} /></button>
              <button type="button" className="round round-end" onClick={agent.stopVoice} aria-label="End the voice conversation" title="End the voice conversation"><Icon name="close" size={18} /></button>
            </> : (!filled || dictating || !busy) && (
              <button type="button" className={`round ${dictating ? "round-live" : "round-plain"}`} onClick={dictate} aria-pressed={dictating}
                aria-label="Dictate" title={dictating ? "Stop dictating" : "Dictate into the text box"}><Icon name={dictating ? "stop" : "mic"} size={dictating ? 16 : 18} {...(dictating && { fill: "currentColor", stroke: "none" })} /></button>
            )}
            {busy && <button type="button" className={filled ? "round" : "round round-solid"} onClick={onStop} aria-label="Stop" title="Stop (Esc)"><Icon name="stop" size={16} fill="currentColor" stroke="none" /></button>}
            {filled ? <button type="submit" className="round round-solid" disabled={over > 0} aria-label="Send" title="Send (Enter)"><Icon name="send" size={18} strokeWidth={2} /></button>
              : !busy && !on && !dictating && <button type="button" className="round round-solid" onClick={talk} disabled={phase === "starting"} aria-label="Talk" title="Talk instead of typing"><Icon name="talk" size={18} strokeWidth={1.9} /></button>}
          </div>
        </div>
      </Light>
      {start && <div className="ground" aria-hidden="true" />}
      {over > 0 && <p className="problem small" role="status">Too long by {over.toLocaleString()} characters. The limit is {MAX_TEXT.toLocaleString()}.</p>}
    </form>
  );
}
