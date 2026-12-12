import { useCallback, useEffect, useRef, useState } from "react";
import type { PipecatClient } from "@pipecat-ai/client-js";
import type { VisualStore } from "./store.ts";
import { visualizeText, type KindHint, type Meta } from "./text-client.ts";
import { fetchHealth, type Health } from "./health.ts";
import { ThemeContext, useThemePref, type ThemePref } from "./theme.ts";
import { Icon, COMPONENT_META, type IconName } from "./icons.tsx";
import { VisualCard } from "./VisualCard.tsx";
import { SettingsDialog } from "./SettingsDialog.tsx";
import { Skeleton } from "./Skeleton.tsx";
import { nextPhase, PHASE_TEXT, type VoicePhase, type VoiceSignal } from "./voice-state.ts";

export interface Item {
  id: string; component?: string; spec: unknown; seq: number;
  streaming: boolean; stale: boolean; failed?: string; prompt: string; source: "text" | "voice"; at: number;
}
type Notice = { tone: "info" | "warn" | "error"; text: string; retry?: boolean } | null;

const MAX_CHARS = 20000;
const KINDS: { value: KindHint; label: string; icon: IconName }[] = [
  { value: "auto", label: "Auto", icon: "spark" },
  { value: "chart", label: "Chart", icon: "bar" },
  { value: "table", label: "Table", icon: "table" },
  { value: "diagram", label: "Diagram", icon: "diagram" },
  { value: "map", label: "Map", icon: "map" },
  { value: "math", label: "Math", icon: "math" },
  { value: "widget", label: "Widget", icon: "widget" },
];
const EXAMPLES: { label: string; icon: IconName; text: string; hint: KindHint }[] = [
  { label: "Compare phone plans", icon: "table", hint: "auto",
    text: "Compare the three phone plans: Basic Rs 299 with 2 GB a day, Plus Rs 449 with 3 GB, Max Rs 699 unlimited" },
  { label: "Signups over time", icon: "line", hint: "auto",
    text: "Monthly signups over time: Jul 120, Aug 180, Sep 240, Oct 310, Nov 390" },
  { label: "How a voice turn works", icon: "diagram", hint: "diagram",
    text: "How does a voice assistant turn go from the mic to the speaker?" },
  { label: "The quadratic formula", icon: "math", hint: "auto", text: "The quadratic formula" },
  { label: "Victoria Memorial", icon: "map", hint: "auto", text: "Where is Victoria Memorial in Kolkata?" },
  { label: "Loan EMI calculator", icon: "widget", hint: "widget", text: "A calculator for loan EMIs" },
];

export function App() {
  const [pref, setPref, theme] = useThemePref();
  const [health, setHealth] = useState<Health | null | undefined>(undefined);
  const [text, setText] = useState("");
  const [hint, setHint] = useState<KindHint>("auto");
  const [items, setItems] = useState<Item[]>([]);
  const [notice, setNotice] = useState<Notice>(null);
  const [busy, setBusy] = useState(false);
  const [phase, setPhase] = useState<VoicePhase>("off");
  const [lines, setLines] = useState<{ you: string; bot: string }>({ you: "", bot: "" });
  const [voiceError, setVoiceError] = useState("");
  const voiceClient = useRef<PipecatClient | null>(null);
  const abort = useRef<AbortController | null>(null);
  const last = useRef<{ text: string; hint: KindHint } | null>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const orb = useRef<HTMLButtonElement>(null);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const refreshHealth = useCallback(() => { void fetchHealth().then(setHealth); }, []);
  useEffect(refreshHealth, [refreshHealth]);

  // "/" focuses the text box from anywhere on the page.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.key === "/" && !/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) && !t.isContentEditable) {
        e.preventDefault(); input.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Grow the text box with its content, up to a limit.
  useEffect(() => {
    const el = input.current; if (!el) return;
    el.style.height = "auto"; el.style.height = `${Math.min(el.scrollHeight, 280)}px`;
  }, [text]);

  const upsert = useCallback((id: string, patch: Partial<Item>) => {
    setItems((prev) => {
      const i = prev.findIndex((x) => x.id === id);
      if (i < 0) return [{ id, spec: undefined, seq: 0, streaming: true, stale: false, prompt: "", source: "text", at: Date.now(), ...patch }, ...prev];
      const next = prev.slice(); next[i] = { ...next[i], ...patch }; return next;
    });
  }, []);

  const watch = useCallback((store: VisualStore, source: "text" | "voice", prompt = "") => {
    store.subscribe((id, v) => {
      if (!v) { setItems((prev) => prev.filter((x) => x.id !== id)); return; }
      // Voice visuals have no "done" event, so they count as ready as soon as their spec validates.
      upsert(id, source === "voice"
        ? { spec: v.spec, seq: v.seq, stale: v.stale, streaming: false, source, prompt: prompt || "From the voice conversation" }
        : { spec: v.spec, seq: v.seq, stale: v.stale });
    });
  }, [upsert]);

  async function run(prompt: string, kind: KindHint) {
    if (!prompt.trim() || busy) return;
    last.current = { text: prompt, hint: kind };
    setBusy(true); setNotice({ tone: "info", text: "Picking the best visual…" });
    const ctrl = new AbortController(); abort.current = ctrl;
    let current: string | null = null;
    try {
      await visualizeText(prompt.trim(), kind, (m: Meta) => {
        if (m.type === "session" && m.mode === "demo") setNotice({ tone: "info", text: "Writing a sample visual (demo mode)…" });
        if (m.type === "session" && m.mode !== "demo") setNotice({ tone: "info", text: "Writing the visual…" });
        if (m.type === "picked") {
          current = m.visual_id;
          upsert(m.visual_id, { component: m.component, prompt: prompt.trim(), streaming: true, source: "text", at: Date.now() });
          requestAnimationFrame(() => document.getElementById(`card-${m.visual_id}`)
            ?.scrollIntoView({ block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }));
        }
        if (m.type === "done") { upsert(m.visual_id, { streaming: false }); setNotice(null); }
        if (m.type === "none") setNotice({ tone: "warn", text: "No visual fits this text. Pick a visual type above and try again." });
        if (m.type === "error") {
          if (current) upsert(current, { streaming: false, failed: m.message });
          setNotice({ tone: "error", text: `Something went wrong: ${m.message}.`, retry: true });
        }
      }, (s) => watch(s, "text"), fetch, ctrl.signal);
    } catch {
      if (ctrl.signal.aborted) {
        if (current) upsert(current, { streaming: false, failed: "Stopped" });
        setNotice({ tone: "info", text: "Stopped." });
      } else {
        if (current) upsert(current, { streaming: false, failed: "Lost the connection" });
        setNotice({ tone: "error", text: "Couldn't reach the server. Is it running on port 8000?", retry: true });
      }
    } finally {
      setBusy(false); abort.current = null;
    }
  }

  function submit(e?: React.FormEvent) { e?.preventDefault(); void run(text, hint); }

  async function toggleVoice() {
    if (phase !== "off") {
      await voiceClient.current?.disconnect(); voiceClient.current = null;
      setPhase("off"); setLines({ you: "", bot: "" }); return;
    }
    setVoiceError("");
    try {
      const { startVoice } = await import("./voice.ts");
      const { client, store } = await startVoice({
        signal: (s: VoiceSignal) => setPhase((p) => nextPhase(p, s)),
        transcript: (who, t) => setLines((l) => ({ ...l, [who]: t })),
        level: (who, lvl) => orb.current?.style.setProperty(who === "you" ? "--you" : "--bot", Math.min(1, lvl * 3).toFixed(2)),
        error: (m) => setVoiceError(m),
      });
      voiceClient.current = client;
      watch(store, "voice");
      setPhase((p) => (p === "connecting" ? "listening" : p));
    } catch (err) {
      setPhase("off");
      setVoiceError(/Permission|NotAllowed/i.test(String(err))
        ? "The browser blocked the microphone. Allow it in the address bar and try again."
        : "Couldn't connect to the voice bot. Start it with python bot.py and check its keys.");
    }
  }

  const remove = (id: string) => setItems((prev) => prev.filter((x) => x.id !== id));
  const status = health === undefined ? { tone: "muted", text: "Connecting…" }
    : health === null ? { tone: "error", text: "Server offline" }
    : health.mode === "demo" ? { tone: "warn", text: "Demo mode" }
    : { tone: "ok", text: health.model ?? "OpenRouter" };

  return (
    <ThemeContext.Provider value={theme}>
      <a className="skip" href="#visuals">Skip to visuals</a>
      <header className="topbar">
        <div className="brand">
          <span className="logo" aria-hidden="true"><Icon name="spark" size={18} /></span>
          <span className="brand-name">Intelligent UI</span>
        </div>
        <div className="topbar-right">
          <button type="button" className={`pill pill-btn pill-${status.tone}`} onClick={() => setSettingsOpen(true)}
            disabled={health === null}
            title={health?.mode === "demo" ? "No OPENROUTER_API_KEY on the server, so visuals are samples. Open settings."
              : health ? "Model that writes the visuals. Open settings to change it." : undefined}>
            <span className="dot" aria-hidden="true" /><span className="pill-text">{status.text}</span>
          </button>
          <ThemeSwitch pref={pref} onChange={setPref} />
          <button type="button" className="icon-btn icon-btn-lg" aria-label="Settings" title="Settings: choose models"
            onClick={() => setSettingsOpen(true)} disabled={health === null}>
            <Icon name="gear" size={19} />
          </button>
        </div>
      </header>

      <div className="layout">
        <aside className="side" aria-label="Ask for a visual">
          <form className="panel composer" onSubmit={submit}>
            <div className="composer-head">
              <h1>What should we show?</h1>
              <p className="muted">Type a question or paste any text. The visual that fits it streams in beside it.</p>
            </div>
            <div className="field">
              <label htmlFor="prompt" className="sr-only">Your text</label>
              <textarea id="prompt" ref={input} value={text} rows={3} maxLength={MAX_CHARS}
                placeholder="e.g. Compare the Basic Rs 299, Plus Rs 449 and Max Rs 699 phone plans"
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) submit(); }} />
              <div className="field-foot">
                <span className="kbd-hint"><kbd>Ctrl</kbd>+<kbd>Enter</kbd> to send · <kbd>/</kbd> to focus</span>
                <span className={text.length > MAX_CHARS * 0.9 ? "count count-warn" : "count"}>{text.length.toLocaleString("en-IN")} / 20,000</span>
              </div>
            </div>

            <fieldset className="kinds">
              <legend>Visual type</legend>
              <div className="chips">
                {KINDS.map((k) => (
                  <label key={k.value} className={hint === k.value ? "chip on" : "chip"}>
                    <input type="radio" name="kind" value={k.value} checked={hint === k.value}
                      onChange={() => setHint(k.value)} />
                    <Icon name={k.icon} size={15} />{k.label}
                  </label>
                ))}
              </div>
            </fieldset>

            <div className="actions">
              {busy
                ? <button type="button" className="btn btn-secondary btn-lg" onClick={() => abort.current?.abort()}>
                    <Icon name="stop" size={16} />Stop</button>
                : <button type="submit" className="btn btn-primary btn-lg" disabled={!text.trim()}>
                    Show visual<Icon name="send" size={16} /></button>}
            </div>

            {notice && (
              <div className={`notice notice-${notice.tone}`} role={notice.tone === "error" ? "alert" : "status"}>
                {notice.tone === "info" && busy ? <span className="spinner" aria-hidden="true" /> : <Icon name={notice.tone === "info" ? "check" : "alert"} size={16} />}
                <span>{notice.text}</span>
                {notice.retry && last.current && (
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => last.current && run(last.current.text, last.current.hint)}>Try again</button>)}
              </div>
            )}

            <div className="examples">
              <h2 className="eyebrow">Try an example</h2>
              <ul>
                {EXAMPLES.map((ex) => (
                  <li key={ex.label}>
                    <button type="button" className="example" disabled={busy} title={ex.text}
                      onClick={() => { setText(ex.text); setHint(ex.hint); void run(ex.text, ex.hint); }}>
                      <span className="example-icon"><Icon name={ex.icon} size={16} /></span><span className="example-label">{ex.label}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          </form>

          <VoicePanel phase={phase} lines={lines} error={voiceError} orbRef={orb} onToggle={toggleVoice} />
        </aside>

        <main id="visuals" className="feed" tabIndex={-1} aria-label="Visuals">
          <div className="feed-head">
            <h2>Visuals {items.length > 0 && <span className="count-badge">{items.length}</span>}</h2>
            {items.length > 0 && (
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setItems([])}>
                <Icon name="trash" size={15} />Clear all</button>)}
          </div>
          {items.length === 0 ? <EmptyState busy={busy} /> : (
            <ol className="cards">
              {items.map((it) => <li key={it.id}><Card item={it} onRemove={() => remove(it.id)} /></li>)}
            </ol>
          )}
        </main>
      </div>
      <SettingsDialog open={settingsOpen} onClose={() => setSettingsOpen(false)} onSaved={refreshHealth} />
    </ThemeContext.Provider>
  );
}

function ThemeSwitch({ pref, onChange }: { pref: ThemePref; onChange: (p: ThemePref) => void }) {
  const opts: { v: ThemePref; icon: IconName; label: string }[] = [
    { v: "light", icon: "sun", label: "Light theme" },
    { v: "system", icon: "monitor", label: "Match the system theme" },
    { v: "dark", icon: "moon", label: "Dark theme" },
  ];
  return (
    <div className="seg" role="radiogroup" aria-label="Theme">
      {opts.map((o) => (
        <button key={o.v} type="button" role="radio" aria-checked={pref === o.v} title={o.label} aria-label={o.label}
          className={pref === o.v ? "seg-btn on" : "seg-btn"} onClick={() => onChange(o.v)}>
          <Icon name={o.icon} size={15} />
        </button>
      ))}
    </div>
  );
}

function VoicePanel({ phase, lines, error, orbRef, onToggle }: {
  phase: VoicePhase; lines: { you: string; bot: string }; error: string;
  orbRef: React.RefObject<HTMLButtonElement | null>; onToggle: () => void;
}) {
  const on = phase !== "off";
  return (
    <section className={`panel voice voice-${phase}`} aria-labelledby="voice-title">
      <div className="voice-row">
        <button ref={orbRef} type="button" className="orb" aria-pressed={on} onClick={onToggle}
          disabled={phase === "connecting"} aria-label={on ? "Stop voice" : "Start voice"}>
          <span className="orb-ring" aria-hidden="true" />
          <Icon name={on ? "stop" : "mic"} size={22} />
        </button>
        <div className="voice-text">
          <h2 id="voice-title">Talk to it</h2>
          <p className="voice-phase" aria-live="polite">
            {on ? PHASE_TEXT[phase] : "The voice bot answers out loud and shows visuals while it talks."}
          </p>
        </div>
        {on && <div className="bars" aria-hidden="true"><i /><i /><i /><i /></div>}
      </div>
      {on && (lines.you || lines.bot) && (
        <dl className="transcript">
          {lines.you && <div><dt>You</dt><dd>{lines.you}</dd></div>}
          {lines.bot && <div><dt>Bot</dt><dd>{lines.bot}</dd></div>}
        </dl>
      )}
      {error && <p className="voice-error" role="alert"><Icon name="alert" size={15} />{error}</p>}
      {!on && !error && <p className="muted small">Needs <code>python bot.py</code> running with OpenRouter, Deepgram and a text-to-speech key.</p>}
    </section>
  );
}

function Card({ item, onRemove }: { item: Item; onRemove: () => void }) {
  const [showSpec, setShowSpec] = useState(false);
  const [copied, setCopied] = useState(false);
  const [events, setEvents] = useState<string[]>([]);
  const meta = COMPONENT_META[item.component ?? ""] ?? { icon: "spark" as IconName, label: "Visual" };
  const state = item.failed ? "failed" : item.stale ? "stale" : item.streaming ? "streaming" : "ready";
  const titleId = `title-${item.id}`;
  const onWidgetEvent = useCallback((name: string, payload: unknown) =>
    setEvents((e) => [`${name}: ${JSON.stringify(payload ?? null).slice(0, 140)}`, ...e].slice(0, 3)), []);

  async function copy() {
    try { await navigator.clipboard.writeText(JSON.stringify(item.spec, null, 2)); setCopied(true); setTimeout(() => setCopied(false), 1500); }
    catch { /* clipboard blocked: nothing to do */ }
  }

  return (
    <article id={`card-${item.id}`} className={`card card-${state}`} aria-labelledby={titleId} aria-busy={state === "streaming"}>
      {state === "streaming" && <div className="progress" aria-hidden="true" />}
      <header className="card-head">
        <span className="type-badge" aria-hidden="true"><Icon name={meta.icon} size={16} /></span>
        <div className="card-titles">
          <h3 id={titleId}>{meta.label}</h3>
          <p className="prompt" title={item.prompt}>
            {item.source === "voice" && <Icon name="mic" size={12} />} {item.prompt}
          </p>
        </div>
        <span className={`state state-${state}`}>
          {state === "streaming" && <><span className="spinner" aria-hidden="true" />Writing{item.seq > 0 ? ` · ${item.seq}` : "…"}</>}
          {state === "ready" && <><Icon name="check" size={13} />Ready</>}
          {state === "stale" && "Resyncing…"}
          {state === "failed" && <><Icon name="alert" size={13} />{item.failed === "Stopped" ? "Stopped" : "Failed"}</>}
        </span>
        <div className="card-actions">
          <button type="button" className="icon-btn" aria-pressed={showSpec} onClick={() => setShowSpec((s) => !s)}
            disabled={item.spec === undefined} title="Show the spec" aria-label="Show the spec"><Icon name="code" size={16} /></button>
          <button type="button" className="icon-btn" onClick={copy} disabled={item.spec === undefined}
            title={copied ? "Copied" : "Copy the spec as JSON"} aria-label={copied ? "Copied" : "Copy the spec as JSON"}>
            <Icon name={copied ? "check" : "copy"} size={16} /></button>
          <button type="button" className="icon-btn" onClick={onRemove} title="Remove" aria-label="Remove this visual">
            <Icon name="close" size={16} /></button>
        </div>
      </header>
      <div className="card-body">
        {item.spec === undefined
          ? (item.failed ? <p className="visual-error" role="status">No visual came back: {item.failed}.</p>
                         : <Skeleton component={item.component} label={`Writing the ${meta.label.toLowerCase()}`} />)
          : <div className="reveal"><VisualCard spec={item.spec} streaming={item.streaming} onWidgetEvent={onWidgetEvent} /></div>}
      </div>
      {events.length > 0 && (
        <div className="widget-log" aria-live="polite">
          <span className="eyebrow">Widget events</span>
          <ul>{events.map((e, i) => <li key={i}><code>{e}</code></li>)}</ul>
        </div>
      )}
      {showSpec && item.spec !== undefined && (
        <pre className="spec" tabIndex={0} aria-label="The visual's spec as JSON">{JSON.stringify(item.spec, null, 2)}</pre>
      )}
    </article>
  );
}

function EmptyState({ busy }: { busy: boolean }) {
  if (busy) return <div className="panel empty-busy"><Skeleton label="Picking the best visual" /></div>;
  return (
    <div className="empty">
      <div className="empty-art" aria-hidden="true">
        {(["bar", "line", "table", "diagram", "map", "math"] as IconName[]).map((n) => <span key={n}><Icon name={n} size={20} /></span>)}
      </div>
      <h3>Your visuals will appear here</h3>
      <ol className="steps">
        <li><b>1</b><span>Type, paste or say something</span></li>
        <li><b>2</b><span>The model picks a chart, table, diagram, map, formula or widget</span></li>
        <li><b>3</b><span>It streams in here, piece by piece</span></li>
      </ol>
    </div>
  );
}
