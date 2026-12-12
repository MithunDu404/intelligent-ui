import { useCallback, useRef, useState } from "react";
import type { PipecatClient } from "@pipecat-ai/client-js";
import type { VisualStore } from "./store.ts";
import { visualizeText, type KindHint, type Meta } from "./text-client.ts";
import { VisualCard } from "./VisualCard.tsx";

interface Item { id: string; component?: string; spec: unknown; streaming: boolean; stale: boolean; prompt: string }

const EXAMPLES = [
  "Compare the three phone plans: Basic Rs 299 with 2 GB a day, Plus Rs 449 with 3 GB, Max Rs 699 unlimited",
  "How does a voice assistant turn go from the mic to the speaker?",
  "Monthly signups over time: Jul 120, Aug 180, Sep 240, Oct 310, Nov 390",
  "The quadratic formula",
  "Where is Victoria Memorial in Kolkata?",
];

export function App() {
  const [text, setText] = useState(EXAMPLES[0]);
  const [hint, setHint] = useState<KindHint>("auto");
  const [items, setItems] = useState<Item[]>([]);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [voice, setVoice] = useState<"off" | "starting" | "on">("off");
  const voiceClient = useRef<PipecatClient | null>(null);

  const upsert = useCallback((id: string, patch: Partial<Item>) => {
    setItems((prev) => {
      const i = prev.findIndex((x) => x.id === id);
      if (i < 0) return [{ id, spec: undefined, streaming: true, stale: false, prompt: "", ...patch }, ...prev];
      const next = prev.slice(); next[i] = { ...next[i], ...patch }; return next;
    });
  }, []);

  const watch = useCallback((store: VisualStore, prompt?: string) => {
    store.subscribe((id, v) => {
      if (!v) setItems((prev) => prev.filter((x) => x.id !== id));
      // Voice visuals have no "done" event, so they render as soon as their spec validates.
      else upsert(id, prompt ? { spec: v.spec, stale: v.stale, streaming: false, prompt } : { spec: v.spec, stale: v.stale });
    });
  }, [upsert]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim() || busy) return;
    setBusy(true); setStatus("Thinking about the best visual...");
    const prompt = text.trim();
    try {
      await visualizeText(prompt, hint, (m: Meta) => {
        if (m.type === "session") setStatus(m.mode === "demo" ? "Demo mode: canned visuals (add ANTHROPIC_API_KEY for real ones)" : "Writing the visual with Claude...");
        if (m.type === "picked") upsert(m.visual_id, { component: m.component, prompt, streaming: true });
        if (m.type === "done") { upsert(m.visual_id, { streaming: false }); setStatus(""); }
        if (m.type === "none") setStatus("No visual fits this text. Try a kind hint.");
        if (m.type === "error") setStatus(`Something went wrong: ${m.message}`);
      }, watch);
    } catch (err) {
      setStatus(`Could not reach the server: ${String(err)}`);
    } finally {
      setBusy(false);
    }
  }

  async function toggleVoice() {
    if (voice === "on") { await voiceClient.current?.disconnect(); voiceClient.current = null; setVoice("off"); return; }
    setVoice("starting"); setStatus("Connecting to the voice bot...");
    try {
      const { startVoice } = await import("./voice.ts");
      const { client, store } = await startVoice();
      voiceClient.current = client;
      watch(store, "(voice)");
      setVoice("on"); setStatus("Voice is on. Ask something out loud.");
    } catch (err) {
      setVoice("off"); setStatus(`Voice could not start: ${String(err)}. Is python bot.py running?`);
    }
  }

  return (
    <main>
      <header>
        <h1>Intelligent UI</h1>
        <p>Type or paste any text. The server picks a visual, writes its spec, and streams it here patch by patch.</p>
      </header>
      <form onSubmit={submit}>
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={4} aria-label="Your text" />
        <div className="row">
          <label>Kind&nbsp;
            <select value={hint} onChange={(e) => setHint(e.target.value as KindHint)}>
              {["auto", "chart", "table", "diagram", "map", "math", "widget"].map((k) => <option key={k}>{k}</option>)}
            </select>
          </label>
          <button type="submit" disabled={busy}>{busy ? "Working..." : "Show visual"}</button>
          <button type="button" onClick={toggleVoice} disabled={voice === "starting"}>
            {voice === "on" ? "Stop voice" : voice === "starting" ? "Starting..." : "Start voice"}
          </button>
        </div>
        <div className="examples">
          {EXAMPLES.map((ex) => <button type="button" key={ex} onClick={() => setText(ex)}>{ex.slice(0, 42)}...</button>)}
          <button type="button" onClick={() => { setText("A calculator for loan EMIs"); setHint("widget"); }}>Loan EMI widget</button>
        </div>
      </form>
      {status && <p role="status" className="status">{status}</p>}
      <section className="visuals">
        {items.map((it) => (
          <article key={it.id} className="card">
            <small>{it.prompt} {it.component ? `· ${it.component}` : ""}{it.stale ? " · resyncing" : ""}</small>
            {it.spec === undefined
              ? <div className="visual-skeleton" aria-busy="true" />
              : <VisualCard spec={it.spec} streaming={it.streaming}
                  onWidgetEvent={(name, payload) => setStatus(`Widget said ${name}: ${JSON.stringify(payload).slice(0, 120)}`)} />}
          </article>
        ))}
      </section>
    </main>
  );
}
