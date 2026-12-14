import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Icon } from "./icons.tsx";
import { Keys } from "./Keys.tsx";
import { download } from "./save-image.ts";
import { backup, restore } from "./saved.ts";
import { KEYS } from "./Shortcuts.tsx";
import type { ThemePref } from "./theme.ts";
import { useDialog } from "./use-dialog.ts";
import {
  CHARTS_TEXT, ROLE_TEXT, SOURCE_TEXT, THINKING_TEXT, defaultThinking, filterModels, formatContext, formatPrice,
  getModels, getSettings, isModelId, resetSettings, saveSettings,
  type ModelInfo, type ModelList, type Pick, type Role, type RoleState, type SettingsState, type SortKey, type Thinking,
} from "./settings-client.ts";

type Choice = { model: string; thinking: Thinking };
type Draft = Record<Role, Choice> & { charts: Role };
const ROLES: Role[] = ["visuals", "voice"];
const SHOW_MAX = 150;
const THEMES: [ThemePref, string][] = [["system", "Match my device"], ["light", "Light"], ["dark", "Dark"]];

const fromState = (s: SettingsState): Draft => ({
  visuals: { model: s.roles.visuals.model, thinking: s.roles.visuals.thinking },
  voice: { model: s.roles.voice.model, thinking: s.roles.voice.thinking },
  charts: s.charts,
});
const same = (a: Choice, b: Choice) => a.model === b.model && a.thinking === b.thinking;

/** The settings page, as a modal dialog. Loads its own data each time it opens. */
export function SettingsDialog({ open, onClose, onSaved, themePref, onThemePref }: {
  open: boolean; onClose: () => void; onSaved: () => void; themePref: ThemePref; onThemePref: (p: ThemePref) => void;
}) {
  const [state, setState] = useState<SettingsState | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [models, setModels] = useState<ModelList | null>(null);
  const [modelsLoading, setModelsLoading] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [tab, setTab] = useState<Role>("visuals");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [asking, setAsking] = useState<"discard" | "reset" | null>(null);
  const titleId = useId();
  const had = useRef("");   // which keys there were when it opened

  async function loadModels(refresh = false) {
    setModelsLoading(true);
    try { setModels(await getModels(refresh)); }
    catch (e) { setModels({ models: [], source: "offline", error: `Couldn't load the model list (${(e as Error).message}).` }); }
    finally { setModelsLoading(false); }
  }

  function load() {
    setLoadError(null);
    getSettings().then((s) => { setState(s); setDraft(fromState(s)); had.current = hasKeys(s); })
      .catch((e) => setLoadError(`Couldn't read the settings from the server (${(e as Error).message}).`));
  }
  useEffect(() => {
    if (!open) return;
    setMessage(null); setAsking(null);
    load();
    if (!models || models.error) void loadModels();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const saved = state ? fromState(state) : null;
  const changed = !!(draft && saved) && ROLES.filter((r) => !same(draft[r], saved[r]));
  const chartsMoved = !!(draft && saved) && draft.charts !== saved.charts;
  const dirty = chartsMoved || !!changed && changed.length > 0;

  function leave() {
    onClose();
    if (state && had.current !== hasKeys(state)) location.reload();   // the voice kit asks only once which services have a key
  }
  function close() {
    if (asking) setAsking(null);
    else if (dirty) setAsking("discard");
    else leave();
  }
  const dialog = useDialog(open, close);

  function moveTab(e: KeyboardEvent) {
    const at = ROLES.indexOf(tab);
    const to = ({ ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: ROLES.length - 1 } as Record<string, number>)[e.key];
    if (to === undefined) return;
    e.preventDefault();
    const next = ROLES[(to + ROLES.length) % ROLES.length];
    setTab(next);
    document.getElementById(`tab-${next}`)?.focus();
  }

  async function save() {
    if (!draft || !changed || !dirty) return;
    setSaving(true); setMessage(null);
    try {
      const body: Partial<Draft> = {};
      for (const r of changed) body[r] = draft[r];
      if (chartsMoved) body.charts = draft.charts;
      const s = await saveSettings(body);
      setState(s); setDraft(fromState(s)); onSaved();
      const parts = changed.map((r) => r === "visuals"
        ? `visuals use ${s.roles.visuals.model} from your next request`
        : `answers use ${s.roles.voice.model} from your next question`);
      if (chartsMoved) parts.push(`charts come from the ${CHARTS_TEXT[s.charts].label.toLowerCase()}`);
      setMessage({ tone: "ok", text: `Saved. ${cap(parts.join(", and "))}.` });
    } catch (e) {
      setMessage({ tone: "error", text: `Not saved: ${(e as Error).message}` });
    } finally { setSaving(false); }
  }

  async function reset() {
    setAsking(null); setSaving(true); setMessage(null);
    try {
      const s = await resetSettings();
      setState(s); setDraft(fromState(s)); onSaved();
      setMessage({ tone: "ok", text: "Reset. The app now uses server/.env or the recommended default." });
    } catch (e) { setMessage({ tone: "error", text: `Not reset: ${(e as Error).message}` }); }
    finally { setSaving(false); }
  }

  const keys = state && <Keys state={state} onState={(s) => { setState(s); onSaved(); }} />;
  return (
    <dialog {...dialog} className="settings" aria-labelledby={titleId} onCancel={(e) => { if (e.target !== e.currentTarget) return; e.preventDefault(); close(); }} onClose={() => { if (open) leave(); }}>
      <div className="settings-inner">
        <header className="settings-head">
          <h2 id={titleId}>Settings</h2>
          <button type="button" className="icon-btn" aria-label="Close settings" onClick={close}><Icon name="close" /></button>
        </header>

        <section>
          <h3 id="theme-h">Appearance</h3>
          <div className="switch" role="radiogroup" aria-labelledby="theme-h">
            {THEMES.map(([value, label]) => (
              <label key={value}><input type="radio" name="theme" checked={themePref === value} onChange={() => onThemePref(value)} />{label}</label>
            ))}
          </div>
        </section>

        {loadError ? <div className="notice notice-error" role="alert"><Icon name="alert" /><span>{loadError} <button type="button" className="link" onClick={load}>Try again</button></span></div>
          : !state || !draft ? <div className="settings-loading" aria-busy="true">Loading settings…</div>
          : <>
            {!state.editable && (
              <div className="notice notice-warn" role="status"><Icon name="alert" />
                <span>You can look, but only the computer running the server can change keys and models, since they spend your credit.</span></div>
            )}
            {!state.keys.openrouter.source && keys}
            <section className="settings-section">
              <h3 id="charts-h">Who makes charts, tables and timelines</h3>
              <div className="switch" role="radiogroup" aria-labelledby="charts-h">
                {(Object.keys(CHARTS_TEXT) as Role[]).map((r) => (
                  <label key={r}><input type="radio" name="charts" checked={draft.charts === r} disabled={!state.editable || saving}
                    onChange={() => { setMessage(null); setDraft({ ...draft, charts: r }); }} />{CHARTS_TEXT[r].label}</label>
                ))}
              </div>
              <p className="muted small">{CHARTS_TEXT[draft.charts].does}</p>
            </section>
            <section className="settings-section"><h3>Models</h3><Demo state={state} />
              {state.problems.map((p) => <div key={p} className="notice notice-warn" role="status"><Icon name="alert" /><span>{p}</span></div>)}</section>

            <div className="switch settings-tabs" role="tablist" aria-label="Which part of the app" onKeyDown={moveTab}>
              {ROLES.map((r) => (
                <button key={r} type="button" role="tab" id={`tab-${r}`} aria-selected={tab === r} aria-controls={`panel-${r}`} tabIndex={tab === r ? 0 : -1}
                  onClick={() => setTab(r)}>
                  {ROLE_TEXT[r].title}
                  {changed && changed.includes(r) && " (unsaved)"}
                </button>
              ))}
            </div>

            {ROLES.map((r) => (
              <div key={r} role="tabpanel" id={`panel-${r}`} aria-labelledby={`tab-${r}`} hidden={tab !== r}>
                <RolePicker role={r} current={state.roles[r]} choice={draft[r]} picks={state.recommended}
                  models={models} modelsLoading={modelsLoading} disabled={!state.editable || saving}
                  onRefresh={() => void loadModels(true)}
                  onChange={(c) => { setMessage(null); setDraft({ ...draft, [r]: c }); }} />
              </div>
            ))}
            {state.keys.openrouter.source && keys}
          </>}
        <Copies />
        <Shortcuts />

        <footer className="settings-foot">
          {asking ? <>
            <div className="settings-status" role="alert">{asking === "discard" ? "Leave without saving the change?" : "Forget the models chosen here and use the defaults?"}</div>
            <button type="button" className="btn btn-sm" autoFocus onClick={() => setAsking(null)}>{asking === "discard" ? "Keep editing" : "Keep them"}</button>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => { if (asking === "reset") void reset(); else { setDraft(saved); leave(); } }}>
              {asking === "discard" ? "Leave" : "Reset"}</button>
          </> : <>
          <div className="settings-status" role="status" aria-live="polite">
            {message ? <span className={message.tone === "ok" ? "ok-text" : "danger-text"}>{message.text}</span>
              : dirty ? <span className="muted">Unsaved changes</span> : null}
          </div>
          {state?.editable && (state.charts === "visuals" || state.roles.visuals.source === "settings" || state.roles.voice.source === "settings") &&
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setAsking("reset")} disabled={saving}>Reset to defaults</button>}
          <button type="button" className="btn btn-secondary btn-sm" onClick={close}>{dirty ? "Cancel" : "Close"}</button>
          {state?.editable && (
            <button type="button" className="btn btn-primary btn-sm" onClick={() => void save()} disabled={!dirty || saving}>
              {saving ? "Saving…" : "Save"}
            </button>
          )}
          </>}
        </footer>
      </div>
    </dialog>
  );
}

const hasKeys = (s: SettingsState) => `${s.mode} ${Object.values(s.keys).map((k) => !!k.source)}`;
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Why the visuals are samples, when they are. */
function Demo({ state }: { state: SettingsState }) {
  if (state.mode === "openrouter") return null;
  return (
    <div className="notice notice-warn" role="status"><Icon name="alert" />
      <span>{state.keys.openrouter.source
        ? "Demo mode is forced (INTELLIGENT_UI_DEMO=1), so visuals are samples. Your choices are saved for when it's off."
        : "Visuals are samples until you add an OpenRouter key."}</span>
    </div>
  );
}

/** The chats are only in this browser, so this is the one way to keep them safe or to take them along. */
function Copies() {
  const chooser = useRef<HTMLInputElement>(null);
  const [told, setTold] = useState<{ wrong: boolean; text: string } | null>(null);
  function save() {
    const { text, damaged } = backup();
    download(new Blob([text], { type: "application/json" }), "Intelligent UI chats", "json");
    setTold(damaged ? { wrong: true, text: `Saved, but ${damaged === 1 ? "one chat" : `${damaged} chats`} couldn't be read and ${damaged === 1 ? "isn't" : "aren't"} in it.` } : { wrong: false, text: "Saved." });
  }
  async function putBack(file: File) {
    try {
      const added = restore(await file.text());
      if (added) location.reload();   // the page reads its chats once, when it opens
      else setTold({ wrong: false, text: "All of those chats are already here." });
    } catch (e) { setTold({ wrong: true, text: (e as Error).name === "QuotaExceededError" ? "This browser has no room for all of them." : (e as Error).message }); }
  }
  return (
    <section className="settings-section" aria-labelledby="copies-h">
      <h3 id="copies-h">Your chats</h3>
      <p className="muted small">They are kept in this browser only. Save a copy to be safe, or to take them to another browser.</p>
      <p className="connector-acts">
        <button type="button" className="btn btn-sm" onClick={save}>Save a copy</button>
        <button type="button" className="btn btn-sm" onClick={() => chooser.current!.click()}>Put a copy back</button>
        <input ref={chooser} type="file" hidden accept=".json,application/json" onChange={(e) => { const f = e.target.files?.[0]; if (f) void putBack(f); e.target.value = ""; }} />
      </p>
      {told && <p className={told.wrong ? "problem small" : "small"} role={told.wrong ? "alert" : "status"}>{told.text}</p>}
    </section>
  );
}

function Shortcuts() {
  return (
    <section className="settings-section" aria-labelledby="keys-h">
      <h3 id="keys-h">Shortcuts</h3>
      <dl className="facts">{KEYS.map(([key, does]) => <div key={does}><dt>{does}</dt><dd>{key.split(" ").map((k) => <kbd key={k}>{k}</kbd>)}</dd></div>)}
        <div><dt>Ask about a .csv or .txt file</dt><dd>Drop it on the page</dd></div></dl>
    </section>
  );
}

/** One role: what it uses now, our picks for it, every OpenRouter model, and the thinking level. */
export function RolePicker({ role, current, choice, picks, models, modelsLoading, disabled, onChange, onRefresh }: {
  role: Role; current: RoleState; choice: Choice; picks: Pick[];
  models: ModelList | null; modelsLoading: boolean; disabled: boolean;
  onChange: (c: Choice) => void; onRefresh: () => void;
}) {
  const info = ROLE_TEXT[role];
  const [query, setQuery] = useState("");
  const [onlyCapable, setOnlyCapable] = useState(true);
  const [sort, setSort] = useState<SortKey>("recommended");
  const [custom, setCustom] = useState("");
  const listId = useId();

  const rolePicks = picks.filter((p) => p.roles.includes(role));
  const all = models?.models ?? [];
  const byId = useMemo(() => new Map(all.map((m) => [m.id, m])), [all]);
  const shown = useMemo(() => filterModels(all, { query, needs: onlyCapable ? info.needs : null, sort }),
    [all, query, onlyCapable, sort, info.needs]);
  const choose = (id: string) => onChange({ model: id, thinking: id === choice.model ? choice.thinking : defaultThinking(id, picks) });

  const selected = byId.get(choice.model) ?? picks.find((p) => p.id === choice.model);
  const pick = picks.find((p) => p.id === choice.model);
  const unsupported = models?.source === "openrouter" && byId.has(choice.model) && !byId.get(choice.model)![info.needs];
  const unknown = models?.source === "openrouter" && all.length > 0 && !byId.has(choice.model);
  const changed = !same(choice, { model: current.model, thinking: current.thinking });

  return (
    <div className="role">
      <p className="muted">{info.does}</p>

      <section className="now" aria-label={`${info.title} model`}>
        <div className="now-main">
          <span className="now-label">{changed ? "Will use" : "Using now"}</span>
          <strong className="now-name">{selected?.name ?? choice.model}</strong>
          <code className="now-id">{choice.model}</code>
        </div>
        <div className="now-meta">
          {pick && <span className="tag tag-accent">{pick.badge}</span>}
          <span className="tag">{changed ? "Not saved yet" : SOURCE_TEXT[current.source]}</span>
          {selected && <span className="price">{formatPrice(selected.price_in)} in, {formatPrice(selected.price_out)} out <span className="muted">per 1M tokens</span></span>}
        </div>
        {unsupported && <p className="warn-text small"><Icon name="alert" size={14} /> OpenRouter doesn't list {info.needsText} for this model, which this part of the app needs.</p>}
        {/(:|\/)free$/.test(choice.model) && <p className="warn-text small"><Icon name="alert" size={14} /> Free models often stop halfway or get bigger visuals wrong. Claude Haiku below costs very little and rarely does.</p>}
        {unknown && <p className="warn-text small"><Icon name="alert" size={14} /> This id isn't in OpenRouter's list right now. Check the spelling.</p>}
      </section>

      <section className="settings-section" aria-labelledby={`picks-${role}`}>
        <h3 id={`picks-${role}`}>Our picks for {info.title.toLowerCase()}</h3>
        <ul className="picks">
          {rolePicks.map((p) => {
            const on = p.id === choice.model;
            const live = byId.get(p.id);
            return (
              <li key={p.id}>
                <button type="button" className={`pick${on ? " on" : ""}`} aria-pressed={on} disabled={disabled} onClick={() => choose(p.id)}>
                  <span className="pick-top"><span className="tag tag-accent">{p.badge}</span>{on && <Icon name="check" size={16} />}</span>
                  <span className="pick-name">{p.name}</span>
                  <code className="pick-id">{p.id}</code>
                  <span className="pick-why">{p.why}</span>
                  <span className="price">{formatPrice(live?.price_in ?? p.price_in)} in, {formatPrice(live?.price_out ?? p.price_out)} out</span>
                </button>
              </li>
            );
          })}
        </ul>
        <p className="muted small">Picked on 12 Dec 2026 from OpenRouter's listings and its tool-calling test, not from live runs. Prices shown live when OpenRouter's list loads.</p>
      </section>

      <section className="settings-section" aria-labelledby={`all-${role}`}>
        <div className="section-head">
          <h3 id={`all-${role}`}>All OpenRouter models</h3>
          <button type="button" className="link" onClick={onRefresh} disabled={modelsLoading}>
            {modelsLoading ? "Loading…" : "Refresh"}</button>
        </div>
        {models?.error && <div className="notice notice-warn small" role="status"><Icon name="alert" /><span>{models.error}</span></div>}
        <div className="model-tools">
          <label className="search">
            <Icon name="search" size={16} />
            <span className="sr-only">Search models</span>
            <input type="search" placeholder="Search, e.g. claude, llama, free" value={query}
              onChange={(e) => setQuery(e.target.value)} aria-controls={listId} />
          </label>
          <label className="select">
            <span className="sr-only">Sort by</span>
            <select value={sort} onChange={(e) => setSort(e.target.value as SortKey)}>
              <option value="recommended">Our picks first</option>
              <option value="price">Cheapest first</option>
              <option value="name">Name</option>
              <option value="context">Longest context</option>
            </select>
          </label>
        </div>
        <label className="check">
          <input type="checkbox" checked={onlyCapable} onChange={(e) => setOnlyCapable(e.target.checked)} />
          Only models with {info.needsText}
        </label>

        <div className="model-list" id={listId} role="group" aria-label={`Models for ${info.title.toLowerCase()}`} aria-busy={modelsLoading}>
          {models?.error && !all.length ? <p className="muted small pad">The list couldn't be loaded. Press Refresh to try again, or type a model id below.</p>
            : modelsLoading && !all.length ? <p className="muted small pad">Loading OpenRouter's models…</p>
            : !shown.length ? <p className="muted small pad">No model matches. Try fewer words, or untick the filter.</p>
            : shown.slice(0, SHOW_MAX).map((m) => <ModelRow key={m.id} m={m} on={m.id === choice.model} disabled={disabled} onPick={() => choose(m.id)} />)}
        </div>
        <p className="muted small">
          {shown.length > SHOW_MAX ? `Showing ${SHOW_MAX} of ${shown.length}. Search to narrow it down.`
            : all.length ? `${shown.length} of ${all.length} models.` : ""}
        </p>

        <form className="custom-id" onSubmit={(e) => { e.preventDefault(); if (isModelId(custom)) { choose(custom.trim()); setCustom(""); } }}>
          <label htmlFor={`custom-${role}`} className="small">Or type any model id</label>
          <div className="custom-row">
            <input id={`custom-${role}`} placeholder="provider/model" value={custom} disabled={disabled}
              onChange={(e) => setCustom(e.target.value)} aria-invalid={custom !== "" && !isModelId(custom)} aria-describedby={`custom-${role}-form`} spellCheck={false} autoCapitalize="off" />
            <button type="submit" className="btn btn-secondary btn-sm" disabled={disabled || !isModelId(custom)}>Use</button>
          </div>
          <p id={`custom-${role}-form`} className="muted small">{custom !== "" && !isModelId(custom) && "An id has a provider, a slash and a name, such as openai/gpt-5-mini."}</p>
        </form>
      </section>

      <section className="settings-section" aria-labelledby={`think-${role}`}>
        <h3 id={`think-${role}`}>Thinking</h3>
        <div className="switch" role="radiogroup" aria-labelledby={`think-${role}`}>
          {(Object.keys(THINKING_TEXT) as Thinking[]).map((t) => (
            <label key={t}>
              <input type="radio" name={`thinking-${role}`} value={t} checked={choice.thinking === t} disabled={disabled}
                onChange={() => onChange({ ...choice, thinking: t })} />
              {THINKING_TEXT[t]}
            </label>
          ))}
        </div>
        <p className="muted small">Thinking makes a model reason before answering: slower and dearer, sometimes better.
          {role === "voice" ? " Keep it off for calls, where every second of silence shows." : " Off suits most visuals."}
          {" "}Models that can't think ignore it.</p>
      </section>
    </div>
  );
}

function ModelRow({ m, on, disabled, onPick }: { m: ModelInfo; on: boolean; disabled: boolean; onPick: () => void }) {
  return (
    <button type="button" aria-pressed={on} className={`model-row${on ? " on" : ""}`} disabled={disabled} onClick={onPick}>
      <span className="model-main">
        <span className="model-name">{m.name}{m.badge && <span className="tag tag-accent">{m.badge}</span>}</span>
        <code className="model-id">{m.id}</code>
      </span>
      <span className="model-meta">
        <span className="price">{formatPrice(m.price_in)} / {formatPrice(m.price_out)}</span>
        <span className="caps">
          {formatContext(m.context) && <span title="Context window">{formatContext(m.context)}</span>}
          {m.tools && <span title="Supports tool calling">tools</span>}
          {m.structured && <span title="Supports structured outputs">JSON</span>}
          {m.reasoning && <span title="Can think before answering">thinks</span>}
        </span>
      </span>
      {on && <Icon name="check" size={16} className="model-check" />}
    </button>
  );
}
