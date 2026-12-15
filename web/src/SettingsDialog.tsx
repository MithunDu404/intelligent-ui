import { Fragment, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { Connectors } from "./Connectors.tsx";
import type { ConnectorList } from "./connectors.ts";
import { Icon, IconButton, type IconName } from "./icons.tsx";
import { Keys } from "./Keys.tsx";
import type { Memory } from "./memory.ts";
import { MemoryNotes } from "./MemoryNotes.tsx";
import { Choice, Menu } from "./Menu.tsx";
import { download } from "./save-image.ts";
import { backup, restore } from "./saved.ts";
import { ONLINE, signOutHere, storedUser } from "./session.ts";
import { Shortcuts } from "./Shortcuts.tsx";
import type { ThemePref } from "./theme.ts";
import { useDialog } from "./use-dialog.ts";
import { useNarrow } from "./use-settled.ts";
import {
  CHARTS_TEXT, DECIDE_TEXT, FOLLOWS, HEARING_TEXT, LIVE_LANGUAGES, LIVE_VOICES, ROLE_TEXT, TALKING_TEXT, THINKING_TEXT, defaultThinking, filterModels, formatPrice,
  getModels, getSettings, isModelId, resetSettings, saveSettings,
  type ChartsBy, type Decide, type Hearing, type Talking, type ModelInfo, type ModelList, type Pick, type Role, type RoleState, type SettingsState, type SortKey, type Thinking,
} from "./settings-client.ts";

export type Page = "general" | "models" | "voice" | "choices" | "keys" | "connectors" | "memory" | "shortcuts";
const PAGES: [Page, string, IconName][] = [["general", "General", "settings"], ["models", "Models", "model"], ["voice", "Voice", "talk"],
  ["choices", "Quick choices", "check"], ["keys", "Keys", "key"],
  ["connectors", "Connectors", "plug"], ["memory", "Memory", "memory"], ["shortcuts", "Shortcuts", "keyboard"]];
const ROLES: Role[] = ["voice", "visuals", "exact", "interactive", "drawing", "complex"];
const CHARTS: ChartsBy[] = ["voice", "visuals"];
const sameAs = (role: Role) => `Same as ${ROLE_TEXT[FOLLOWS[role]!].title.replace(/^./, (c) => c.toLowerCase())}`;
const SHOW_MAX = 150;
const THEMES: [ThemePref, string][] = [["system", "Auto"], ["light", "Light"], ["dark", "Dark"]];
const SORTS: [SortKey, string][] = [["recommended", "Our picks first"], ["price", "Cheapest first"], ["name", "By name"]];

/** Everything that can be set, one page for each kind. A choice counts at once. On a phone the list of pages comes first. */
export function SettingsDialog({ open, page, onPage, onClose, onSaved, themePref, onThemePref, chats, onClearChats, apps, onApps, memory, onMemory }: {
  open: boolean; page: Page | null; onPage: (p: Page | null) => void; onClose: () => void; onSaved: () => void; themePref: ThemePref; onThemePref: (p: ThemePref) => void;
  chats: number; onClearChats: () => void; apps: ConnectorList | null; onApps: (l: ConnectorList) => void; memory: Memory | null; onMemory: (m: Memory) => void;
}) {
  const narrow = useNarrow("(max-width: 640px)");
  const at = page ?? (narrow ? null : "general");
  const [state, setState] = useState<SettingsState | null>(null);
  const [problem, setProblem] = useState("");
  const [role, setRole] = useState<Role | null>(null);   // whose model is being chosen
  const titleId = useId();
  const had = useRef("");   // which keys there were when it opened
  const navRef = useRef<HTMLElement>(null);
  const headRef = useRef<HTMLHeadingElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const prev = useRef<{ open: boolean; at: Page | null; role: Role | null }>({ open: false, at: null, role: null });
  const lastPage = useRef<Page | null>(null);
  const lastRole = useRef<Role | null>(null);

  function load() {
    setProblem("");
    getSettings().then((s) => { setState(s); had.current ||= hasKeys(s); })
      .catch((e) => setProblem(`The settings couldn't be read (${(e as Error).message}).`));
  }
  useEffect(() => { if (open) { had.current = ""; load(); } }, [open]);
  useEffect(() => setRole(null), [page, open]);
  useEffect(() => {
    if (at) lastPage.current = at;
    if (role) lastRole.current = role;
  }, [at, role]);
  useEffect(() => {
    const was = prev.current;
    prev.current = { open, at, role };
    if (!open || !was.open) return;
    if (was.role !== role && was.at === at) {
      if (role) headRef.current?.focus();
      else {
        const btn = lastRole.current && bodyRef.current?.querySelector<HTMLButtonElement>(`[data-role="${lastRole.current}"]`);
        (btn ?? headRef.current)?.focus();
      }
      return;
    }
    if (narrow && was.at !== at) {
      if (at) headRef.current?.focus();
      else {
        const btn = lastPage.current && navRef.current?.querySelector<HTMLButtonElement>(`[data-page="${lastPage.current}"]`);
        btn?.focus();
      }
    }
  }, [open, at, role, narrow]);

  function leave() {
    onClose();
    if (state && had.current && had.current !== hasKeys(state)) location.reload();   // the voice kit asks only once which services have a key
  }
  const dialog = useDialog(open, leave);
  const back = role ? () => setRole(null) : narrow && at ? () => onPage(null) : undefined;
  const title = role ? ROLE_TEXT[role].title : PAGES.find(([p]) => p === at)?.[1] ?? "Settings";

  const needs = (what: (s: SettingsState) => ReactNode) => (problem
    ? <p className="problem" role="alert">{problem} <button type="button" className="link" onClick={load}>Try again</button></p>
    : !state ? <p className="muted" aria-busy="true">Loading…</p> : what(state));
  const told = (s: SettingsState) => { setState(s); onSaved(); };

  return (
    <dialog {...dialog} className="settings" aria-labelledby={titleId} onCancel={(e) => { if (e.target === e.currentTarget && back) { e.preventDefault(); back(); } }} onClose={() => { if (open) leave(); }}>
      {(!narrow || !at) && (
        <nav ref={navRef} className="settings-nav" aria-label="Settings">
          {narrow && <header className="settings-head"><h2 id={titleId}>Settings</h2><IconButton icon="close" label="Close settings" size={20} onClick={leave} /></header>}
          <ul>{PAGES.map(([p, name, icon]) => (
            <li key={p} className={p === "shortcuts" ? "wide-only" : undefined}><button type="button" data-page={p} aria-current={p === at ? "page" : undefined} onClick={() => onPage(p)}>
              <Icon name={icon} /><span>{name}</span>{narrow && <Icon name="right" size={16} />}</button></li>
          ))}</ul>
        </nav>
      )}
      {at && (
        <div key={role ?? at} className="settings-page">
          <header className="settings-head">
            {back && <IconButton icon="left" label="Back" size={20} onClick={back} />}
            <h2 id={titleId} ref={headRef} tabIndex={-1}>{title}</h2>
            <IconButton icon="close" label="Close settings" size={20} onClick={leave} />
          </header>
          <div ref={bodyRef} className="settings-body">
            {at === "general" && <General themePref={themePref} onThemePref={onThemePref} chats={chats} onClearChats={onClearChats} />}
            {at === "models" && needs((s) => <Models state={s} onState={told} role={role} onRole={setRole} />)}
            {at === "voice" && needs((s) => <Voice state={s} onState={told} onKeys={() => onPage("keys")} />)}
            {at === "choices" && needs((s) => <QuickChoices state={s} onState={told} onKeys={() => onPage("keys")} />)}
            {at === "keys" && needs((s) => <Keys state={s} onState={told} />)}
            {at === "connectors" && <Connectors list={apps} onList={onApps} />}
            {at === "memory" && <MemoryNotes memory={memory} onMemory={onMemory} channels={apps?.connectors ?? []} />}
            {at === "shortcuts" && <Shortcuts />}
          </div>
        </div>
      )}
    </dialog>
  );
}

const hasKeys = (s: SettingsState) => `${s.mode} ${s.hearing} ${s.talking} ${s.decide.memory} ${s.decide.drawings} ${Object.values(s.keys).map((k) => !!k.source)}`;

/** Saves one change and shows why it wasn't saved. */
function useKeep(onState: (s: SettingsState) => void) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  async function keep(job: () => Promise<SettingsState>) {
    setBusy(true); setProblem("");
    try { onState(await job()); }
    catch (e) { setProblem(`Not saved: ${(e as Error).message}`); }
    finally { setBusy(false); }
  }
  return { busy, problem, keep };
}

function NeedsGoogle({ state, onKeys }: { state: SettingsState; onKeys: () => void }) {
  return state.keys.gemini.source ? null
    : <p className="small warn-text" role="status"><Icon name="alert" size={14} />This needs your Google AI Studio key. <button type="button" className="link" onClick={onKeys}>Add it</button></p>;
}

/** Who hears you, and whether one Gemini Live model does all of the talking. */
function Voice({ state, onState, onKeys }: { state: SettingsState; onState: (s: SettingsState) => void; onKeys: () => void }) {
  const { busy, problem, keep } = useKeep(onState);
  const off = !state.editable || busy;
  const google = state.hearing === "gemini" || state.talking === "live";
  return (
    <>
      {problem && <p className="problem small" role="alert">{problem}</p>}
      {!state.editable && <p className="small muted">Only the computer running the server can change these.</p>}
      {google && <NeedsGoogle state={state} onKeys={onKeys} />}
      <div className="set-row">
        <span id="talking-h">Talking<span className="muted small">{TALKING_TEXT[state.talking].does}</span></span>
        <div className="switch" role="radiogroup" aria-labelledby="talking-h">
          {(Object.keys(TALKING_TEXT) as Talking[]).map((t) => <label key={t}><input type="radio" name="talking" checked={state.talking === t} disabled={off} onChange={() => void keep(() => saveSettings({ talking: t }))} />{TALKING_TEXT[t].label}</label>)}
        </div>
      </div>
      {state.talking === "live" && <>
        <label className="set-row select"><span>Voice</span>
          <select value={state.live.voice} disabled={off} onChange={(e) => void keep(() => saveSettings({ live: { ...state.live, voice: e.target.value } }))}>
            {[...new Set([state.live.voice, ...LIVE_VOICES])].map((v) => <option key={v}>{v}</option>)}
          </select></label>
        <label className="set-row select"><span>Language<span className="muted small">Any lets it follow you between Hindi and English</span></span>
          <select value={state.live.language} disabled={off} onChange={(e) => void keep(() => saveSettings({ live: { ...state.live, language: e.target.value as typeof state.live.language } }))}>
            {LIVE_LANGUAGES.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
          </select></label>
        <label className="set-row select"><span>Thinking<span className="muted small">Minimal answers soonest</span></span>
          <select value={state.live.thinking} disabled={off} onChange={(e) => void keep(() => saveSettings({ live: { ...state.live, thinking: e.target.value as typeof state.live.thinking } }))}>
            <option value="minimal">Minimal</option><option value="low">Low</option>
          </select></label>
        <p className="small muted">Typed questions still go to the Chat model, outside a call.</p>
      </>}
      <div className="set-row">
        <span id="hearing-h">{state.talking === "live" ? "Writing down what you say" : "Hearing"}<span className="muted small">{HEARING_TEXT[state.hearing].does}</span></span>
        <div className="switch" role="radiogroup" aria-labelledby="hearing-h">
          {(Object.keys(HEARING_TEXT) as Hearing[]).map((h) => <label key={h}><input type="radio" name="hearing" checked={state.hearing === h} disabled={off} onChange={() => void keep(() => saveSettings({ hearing: h }))} />{HEARING_TEXT[h].label}</label>)}
        </div>
      </div>
    </>
  );
}

/** Small yes-or-no and one-of-many choices that Gemini Decision makes in a moment, for free. */
export function QuickChoices({ state, onState, onKeys }: { state: SettingsState; onState: (s: SettingsState) => void; onKeys: () => void }) {
  const id = useId();
  const { busy, problem, keep } = useKeep(onState);
  const off = !state.editable || busy;
  return (
    <>
      <p className="small muted">Gemini Decision answers these in a fraction of a second.</p>
      {problem && <p className="problem small" role="alert">{problem}</p>}
      {Object.values(state.decide).some(Boolean) && <NeedsGoogle state={state} onKeys={onKeys} />}
      {(Object.keys(DECIDE_TEXT) as (keyof Decide)[]).map((d) => (
        <div key={d} className="set-row">
          <span id={`${id}-${d}`}>{DECIDE_TEXT[d].title}<span className="muted small">{DECIDE_TEXT[d].does}</span></span>
          <label className="toggle">
            <input type="checkbox" role="switch" aria-labelledby={`${id}-${d}`} checked={state.decide[d]} disabled={off} onChange={(e) => void keep(() => saveSettings({ decide: { ...state.decide, [d]: e.target.checked } }))} />
          </label>
        </div>
      ))}
    </>
  );
}

/** The look, and the chats. They are only in this browser, so a copy is the one way to keep them safe or to take them along. */
function General({ themePref, onThemePref, chats, onClearChats }: { themePref: ThemePref; onThemePref: (p: ThemePref) => void; chats: number; onClearChats: () => void }) {
  const chooser = useRef<HTMLInputElement>(null);
  const [told, setTold] = useState<{ wrong: boolean; text: string } | null>(null);
  const [sure, setSure] = useState(false);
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
    <>
      <div className="set-row">
        <span id="theme-h">Theme</span>
        <div className="switch" role="radiogroup" aria-labelledby="theme-h">
          {THEMES.map(([value, label]) => <label key={value}><input type="radio" name="theme" checked={themePref === value} onChange={() => onThemePref(value)} />{label}</label>)}
        </div>
      </div>
      <h3>Chats</h3>
      <p className="muted small">Kept in this browser only.</p>
      <button type="button" className="set-row" onClick={save}><span>Save a copy</span><Icon name="download" /></button>
      <button type="button" className="set-row" onClick={() => chooser.current!.click()}><span>Put a copy back</span><Icon name="undo" /></button>
      <input ref={chooser} type="file" hidden accept=".json,application/json" onChange={(e) => { const f = e.target.files?.[0]; if (f) void putBack(f); e.target.value = ""; }} />
      {chats > 0 && (sure
        ? <div className="set-row confirm-danger" role="alert"><span>Delete {chats === 1 ? "the chat" : `all ${chats} chats`}?</span><span className="set-acts">
            <button type="button" className="btn btn-sm" autoFocus onClick={() => setSure(false)}>Keep</button>
            <button type="button" className="btn btn-danger btn-sm" onClick={() => { setSure(false); onClearChats(); }}>Delete</button></span></div>
        : <button type="button" className="set-row row-danger" onClick={() => setSure(true)}><span>Delete all chats</span><Icon name="trash" /></button>)}
      {told && <p className={told.wrong ? "problem small" : "small"} role={told.wrong ? "alert" : "status"}>{told.text}</p>}
      {ONLINE && <Account />}
    </>
  );
}

function Account() {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  async function out() {
    setBusy(true); setProblem("");
    try { await signOutHere(); }
    catch (e) { setProblem((e as Error).message); setBusy(false); }
  }
  return (
    <>
      <h3>Account</h3>
      <p className="muted small">Signed in as {storedUser()?.email}. Signing out here keeps your other devices signed in.</p>
      <button type="button" className="set-row" disabled={busy} onClick={() => void out()}><span>{busy ? "Signing out…" : "Sign out"}</span></button>
      {problem && <p className="problem small" role="alert">{problem}</p>}
    </>
  );
}

/** Which model does what. With a `role`, the models to choose from for it. */
function Models({ state, onState, role, onRole }: { state: SettingsState; onState: (s: SettingsState) => void; role: Role | null; onRole: (r: Role | null) => void }) {
  const [models, setModels] = useState<ModelList | null>(null);
  const { busy, problem, keep } = useKeep(onState);
  async function loadModels(refresh = false) {
    try { setModels(await getModels(refresh)); }
    catch (e) { setModels({ models: [], source: "offline", error: `The list of models couldn't be loaded (${(e as Error).message}).` }); }
  }
  useEffect(() => { void loadModels(); }, []);
  const nameOf = (id: string) => (models?.models.find((m) => m.id === id) ?? state.recommended.find((p) => p.id === id))?.name.replace(/^[^:]+: /, "") ?? id;
  const off = !state.editable || busy;
  const chosen = ROLES.some((r) => state.roles[r].source === "settings") || state.charts !== "voice";

  return (
    <>
      {problem && <p className="problem small" role="alert">{problem}</p>}
      {!state.editable && <p className="small muted">Only the computer running the server can change these.</p>}
      {role ? <RolePicker role={role} current={state.roles[role]} picks={state.recommended} models={models} disabled={off} onRefresh={() => void loadModels(true)}
        onChange={(c) => void keep(() => saveSettings({ [role]: c }))} /> : <>
        {state.mode !== "openrouter" && <p className="small">{state.keys.openrouter.source ? "Demo mode is forced (INTELLIGENT_UI_DEMO=1), so visuals are samples." : "Visuals are samples until you add an OpenRouter key."}</p>}
        {state.problems.map((p) => <p key={p} className="small warn-text" role="status"><Icon name="alert" size={14} />{p}</p>)}
        {ROLES.map((r) => (
          <Fragment key={r}>
          {r === "visuals" && <h3>Visuals, easiest first</h3>}
          <button type="button" className="set-row" data-role={r} onClick={() => onRole(r)}>
            <span>{ROLE_TEXT[r].title}<span className="muted small">{ROLE_TEXT[r].does}</span></span>
            <span className="set-value"><span>{state.roles[r].source === FOLLOWS[r] ? sameAs(r) : nameOf(state.roles[r].model)}</span><Icon name="right" size={16} /></span>
          </button>
          </Fragment>
        ))}
        <div className="set-row">
          <span id="charts-h">Charts and tables<span className="muted small">{CHARTS_TEXT[state.charts].does}</span></span>
          <div className="switch" role="radiogroup" aria-labelledby="charts-h">
            {CHARTS.map((r) => <label key={r}><input type="radio" name="charts" checked={state.charts === r} disabled={off} onChange={() => void keep(() => saveSettings({ charts: r }))} />{CHARTS_TEXT[r].label}</label>)}
          </div>
        </div>
        {state.editable && chosen && <button type="button" className="link small set-reset" disabled={busy} onClick={() => void keep(resetSettings)}>Use the defaults</button>}
      </>}
    </>
  );
}

/** Every model that can do this job, our picks first, and how much it thinks. */
export function RolePicker({ role, current, picks, models, disabled, onChange, onRefresh }: {
  role: Role; current: RoleState; picks: Pick[]; models: ModelList | null; disabled: boolean; onChange: (c: { model: string; thinking: Thinking } | null) => void; onRefresh: () => void;
}) {
  const info = ROLE_TEXT[role];
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SortKey>("recommended");
  const all = models?.models;
  const [first] = useState(current.source === FOLLOWS[role] ? "" : current.model);   // so the list doesn't jump when another is chosen
  const here = useMemo(() => new Map(picks.filter((p) => p.roles.includes(role)).map((p) => [p.id, p])), [picks, role]);
  const shown = useMemo(() => {
    const rank = (id: string) => (id === first ? 3 : here.get(id)?.best_for.includes(role) ? 2 : here.has(id) ? 1 : 0);
    const found = filterModels(all ?? [], { query, needs: info.needs, sort });
    return sort === "recommended" ? [...found].sort((a, b) => rank(b.id) - rank(a.id)) : found;
  }, [all, query, sort, info.needs, here, first, role]);
  const choose = (model: string) => onChange({ model, thinking: model === current.model ? current.thinking : defaultThinking(model, picks) });
  const follows = current.source === FOLLOWS[role];
  const typed = query.trim();
  const now = all?.find((m) => m.id === current.model);
  const warning = now && !now[info.needs] ? `This model isn't listed with ${info.needsText}, which it needs here.`
    : models?.source === "openrouter" && !now ? "OpenRouter doesn't list this model now." : /(:|\/)free$/.test(current.model) ? "Free models are slow and often stop halfway." : "";

  return (
    <>
      {warning && <p className="small warn-text"><Icon name="alert" size={14} />{warning}</p>}
      <label className="set-row select"><span>Thinking<span className="muted small">{now && !now.levels.includes("off") && now.levels.length ? "This model can't turn it off" : "Slower, sometimes better"}</span></span>
        <select value={current.thinking} disabled={disabled} onChange={(e) => onChange({ model: current.model, thinking: e.target.value as Thinking })}>
          {(Object.keys(THINKING_TEXT) as Thinking[]).filter((t) => t === "auto" || t === current.thinking || !now || now.levels.includes(t))
            .map((t) => <option key={t} value={t}>{THINKING_TEXT[t]}{t === "auto" && now?.default_level ? ` (${now.default_level})` : ""}</option>)}
        </select></label>
      <div className="model-tools">
        <label className="search"><Icon name="search" size={16} /><span className="sr-only">Search models, or type the id of any</span>
          <input type="search" placeholder="Search" value={query} spellCheck={false} autoCapitalize="off" onChange={(e) => setQuery(e.target.value)} /></label>
        <Menu label="Order of the list">
          {SORTS.map(([value, label]) => <Choice key={value} icon={value === sort ? "check" : "sort"} onClick={() => setSort(value)}>{label}</Choice>)}
          <Choice icon="retry" onClick={onRefresh}>Load the list again</Choice>
        </Menu>
      </div>
      {models?.error && <p className="small warn-text" role="status"><Icon name="alert" size={14} />{models.error}</p>}
      <div className="model-list" role="group" aria-label={`Models for ${info.title.toLowerCase()}`} aria-busy={!models}>
        {!models && <p className="muted small">Loading…</p>}
        {FOLLOWS[role] && !typed && <button type="button" aria-pressed={follows} className="model-row" disabled={disabled} onClick={() => onChange(null)}>
          <span className="model-main"><span className="model-name">{sameAs(role)}</span></span>{follows && <Icon name="check" size={16} />}</button>}
        {shown.slice(0, SHOW_MAX).map((m) => <ModelRow key={m.id} m={m} pick={here.get(m.id)} best={here.get(m.id)?.best_for.includes(role)} on={m.id === current.model && !follows} disabled={disabled} onPick={() => choose(m.id)} />)}
        {isModelId(typed) && !shown.some((m) => m.id === typed) && <button type="button" className="model-row" disabled={disabled} onClick={() => choose(typed)}><span className="model-main">Use {typed}</span></button>}
        {models && !shown.length && !isModelId(typed) && <p className="muted small">Nothing matches. You can also type a whole id, such as openai/gpt-6-luna.</p>}
        {shown.length > SHOW_MAX && <p className="muted small">And {shown.length - SHOW_MAX} more. Search to find them.</p>}
      </div>
    </>
  );
}

function ModelRow({ m, pick, best, on, disabled, onPick }: { m: ModelInfo; pick?: Pick; best?: boolean; on: boolean; disabled: boolean; onPick: () => void }) {
  return (
    <button type="button" aria-pressed={on} className="model-row" title={m.id} disabled={disabled} onClick={onPick}>
      <span className="model-main"><span className="model-name">{m.name}</span>{pick && <span className="small muted"><b>{best ? "Recommended" : pick.badge}.</b> {pick.why}</span>}</span>
      <span className="price" title="For 1M tokens in, and out">{m.price_in === 0 && m.price_out === 0 ? "free" : `${formatPrice(m.price_in)} / ${formatPrice(m.price_out)}`}</span>
      {on && <Icon name="check" size={16} />}
    </button>
  );
}
