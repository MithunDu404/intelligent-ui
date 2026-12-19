import { Fragment, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { Connectors } from "./Connectors.tsx";
import type { ConnectorList } from "./connectors.ts";
import { Icon, IconButton, Tile, type IconName } from "./icons.tsx";
import { Keys } from "./Keys.tsx";
import type { Memory } from "./memory.ts";
import { MemoryNotes } from "./MemoryNotes.tsx";
import { Notice } from "./Notice.tsx";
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
  isModelId, knownModels, knownSettings, loadModels, loadSettings, resetSettings, saveSettings,
  type Decide, type ModelInfo, type ModelList, type Pick, type Role, type RoleState, type SettingsState, type SortKey, type Thinking,
} from "./settings-client.ts";

export type Page = "general" | "models" | "voice" | "choices" | "keys" | "connectors" | "memory" | "shortcuts";
const PAGES: [Page, string, IconName][] = [["general", "General", "settings"], ["models", "Models", "model"], ["voice", "Voice", "talk"],
  ["choices", "Quick choices", "check"], ["keys", "Keys", "key"],
  ["connectors", "Connectors", "plug"], ["memory", "Memory", "memory"], ["shortcuts", "Shortcuts", "keyboard"]];
const ROLES: Role[] = ["voice", "visuals", "exact", "interactive", "drawing", "complex"];
const ROLE_KIND: Record<Role, string> = { voice: "", visuals: "bar_chart", exact: "map", interactive: "widget", drawing: "drawing", complex: "scene3d" };
const DECIDE_ICON: Record<keyof Decide, IconName> = { visuals: "table", memory: "memory", photos: "image", drawings: "pen" };
const sameAs = (role: Role) => `Same as ${ROLE_TEXT[FOLLOWS[role]!].title.replace(/^./, (c) => c.toLowerCase())}`;
const SHOW_MAX = 150;
const THEMES: [ThemePref, string][] = [["system", "Auto"], ["light", "Light"], ["dark", "Dark"]];
type Keep = (job: () => Promise<SettingsState>, guess?: (s: SettingsState) => SettingsState) => void;
const SORTS: [SortKey, string][] = [["recommended", "Our picks first"], ["price", "Cheapest first"], ["name", "By name"]];

/** Everything that can be set, one page for each kind. A choice counts at once. On a phone the list of pages comes first. */
export function SettingsDialog({ open, page, onPage, onClose, onSaved, themePref, onThemePref, chats, onClearChats, apps, onApps, memory, onMemory }: {
  open: boolean; page: Page | null; onPage: (p: Page | null) => void; onClose: () => void; onSaved: () => void; themePref: ThemePref; onThemePref: (p: ThemePref) => void;
  chats: number; onClearChats: () => void; apps: ConnectorList | null; onApps: (l: ConnectorList) => void; memory: Memory | null; onMemory: (m: Memory) => void;
}) {
  const narrow = useNarrow("(max-width: 640px)");
  const at = page ?? (narrow ? null : "general");
  const [state, setState] = useState(knownSettings);
  const [problem, setProblem] = useState("");
  const [unsaved, setUnsaved] = useState("");
  const [busy, setBusy] = useState(false);
  const saved = useRef(state);   // as the server has it
  const saves = useRef({ made: 0, left: 0, last: Promise.resolve() });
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
    const { made } = saves.current;
    loadSettings().then((s) => {
      if (made !== saves.current.made) return;   // something was changed since it was asked
      had.current = hasKeys(s); saved.current = s; setState(s);
    })
      .catch((e) => setProblem(`${(e as Error).message.replace(/^./, (c) => c.toUpperCase())}.`));
  }
  useEffect(() => { if (!open) return;
    had.current = saved.current ? hasKeys(saved.current) : "";
    load();
    loadModels().catch((e) => console.warn("The list of models couldn't be loaded ahead of time:", e));
  }, [open]);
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

  async function leave() {
    setUnsaved("");
    onClose();
    const before = had.current;
    await saves.current.last;
    if (saved.current && before && before !== hasKeys(saved.current)) location.reload();   // the voice kit asks only once which services have a key
  }
  const dialog = useDialog(open, () => void leave());
  const back = role ? () => setRole(null) : narrow && at ? () => go(null) : undefined;
  const title = role ? ROLE_TEXT[role].title : PAGES.find(([p]) => p === at)?.[1] ?? "Settings";

  const needs = (what: (s: SettingsState) => ReactNode) => (problem
    ? <Notice title="Settings couldn't be loaded" actions={<button type="button" className="btn" onClick={load}>Try again</button>}>{problem}</Notice>
    : !state ? <p className="muted" aria-busy="true">Loading…</p> : what(state));
  const go = (p: Page | null) => { setUnsaved(""); onPage(p); };
  const told = (s: SettingsState) => { saves.current.made++; saved.current = s; if (!saves.current.left) setState(s); onSaved(); };
  /** Shows a change at once and saves it. When it can't be saved, the page goes back to what the server has and says why. */
  const keep: Keep = (job, guess) => {
    const all = saves.current;
    all.made++; all.left++;
    setUnsaved(""); setBusy(true);
    if (guess) setState((s) => s && guess(s));
    all.last = all.last.then(job).then((s) => { saved.current = s; onSaved(); }, (e) => setUnsaved(`Not saved: ${(e as Error).message}`))
      .then(() => { if (--all.left) return; setState(saved.current); setBusy(false); });
  };

  return (
    <dialog {...dialog} className="settings" aria-labelledby={titleId} onCancel={(e) => { if (e.target === e.currentTarget && back) { e.preventDefault(); back(); } }} onClose={() => { if (open) void leave(); }}>
      {(!narrow || !at) && (
        <nav ref={navRef} className="settings-nav" aria-label="Settings">
          {narrow && <header className="settings-head"><h2 id={titleId}>Settings</h2><IconButton icon="close" label="Close settings" size={20} onClick={leave} /></header>}
          <ul>{PAGES.map(([p, name, icon]) => (
            <li key={p} className={p === "shortcuts" ? "wide-only" : undefined}><button type="button" data-page={p} aria-current={p === at ? "page" : undefined} onClick={() => go(p)}>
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
            {unsaved && <Notice compact>{unsaved}</Notice>}
            {at === "general" && <General themePref={themePref} onThemePref={onThemePref} chats={chats} onClearChats={onClearChats} />}
            {at === "models" && needs((s) => <Models state={s} keep={keep} busy={busy} role={role} onRole={setRole} />)}
            {at === "voice" && needs((s) => <Voice state={s} keep={keep} onKeys={() => go("keys")} />)}
            {at === "choices" && needs((s) => <QuickChoices state={s} keep={keep} onKeys={() => go("keys")} />)}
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

type Options<T extends string> = readonly (readonly [T, string])[];
const labelled = <T extends string>(texts: Record<T, { label: string }>) => (Object.keys(texts) as T[]).map((t) => [t, texts[t].label] as const);
interface RowProps<T extends string> { icon: IconName; title: string; does?: string; options: Options<T>; value: T; off?: boolean; onPick: (value: T) => void }

/** A few choices side by side. */
function PickOne<T extends string>({ name, icon, title, does, options, value, off, onPick }: RowProps<T> & { name: string }) {
  return (
    <div className="set-row">
      <Tile icon={icon} />
      <span id={`${name}-h`}>{title}{does && <span className="muted small">{does}</span>}</span>
      <div className="switch" role="radiogroup" aria-labelledby={`${name}-h`}>
        {options.map(([v, label]) => <label key={v}><input type="radio" name={name} checked={value === v} disabled={off} onChange={() => onPick(v)} />{label}</label>)}
      </div>
    </div>
  );
}

function SelectRow<T extends string>({ icon, title, does, options, value, off, onPick }: RowProps<T>) {
  return (
    <label className="set-row select"><Tile icon={icon} /><span>{title}{does && <span className="muted small">{does}</span>}</span>
      <select value={value} disabled={off} onChange={(e) => onPick(e.target.value as T)}>
        {options.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
      </select></label>
  );
}

function NeedsGoogle({ state, onKeys }: { state: SettingsState; onKeys: () => void }) {
  return state.keys.gemini.source ? null
    : <Notice tone="warn" compact actions={<button type="button" className="btn" onClick={onKeys}>Add it</button>}>This needs your Google AI Studio key.</Notice>;
}

/** Who hears you, and whether one Gemini Live model does all of the talking. */
function Voice({ state, keep, onKeys }: { state: SettingsState; keep: Keep; onKeys: () => void }) {
  const off = !state.editable;
  const google = state.hearing === "gemini" || state.talking === "live";
  const pick = (change: Partial<SettingsState>) => keep(() => saveSettings(change), (s) => ({ ...s, ...change }));
  const live = (change: Partial<SettingsState["live"]>) => pick({ live: { ...state.live, ...change } });
  return (
    <>
      {!state.editable && <p className="small muted">Only the computer running the server can change these.</p>}
      {google && <NeedsGoogle state={state} onKeys={onKeys} />}
      <PickOne icon="talk" name="talking" title="Talking" does={TALKING_TEXT[state.talking].does} options={labelled(TALKING_TEXT)} value={state.talking} off={off} onPick={(talking) => pick({ talking })} />
      {state.talking === "live" && <>
        <SelectRow icon="play" title="Voice" options={[...new Set([state.live.voice, ...LIVE_VOICES])].map((v) => [v, v])} value={state.live.voice} off={off} onPick={(voice) => live({ voice })} />
        <SelectRow icon="chat" title="Language" does="Any lets it follow you between Hindi and English" options={LIVE_LANGUAGES} value={state.live.language} off={off} onPick={(language) => live({ language })} />
        <SelectRow icon="model" title="Thinking" does="Minimal answers soonest" options={[["minimal", "Minimal"], ["low", "Low"]]} value={state.live.thinking} off={off} onPick={(thinking) => live({ thinking })} />
        <p className="small muted">Typed questions still go to the Chat model, outside a call.</p>
      </>}
      <PickOne icon="mic" name="hearing" title={state.talking === "live" ? "Writing down what you say" : "Hearing"} does={HEARING_TEXT[state.hearing].does} options={labelled(HEARING_TEXT)} value={state.hearing} off={off}
        onPick={(hearing) => pick({ hearing })} />
    </>
  );
}

/** Small yes-or-no and one-of-many choices that Gemini Decision makes in a moment, for free. */
export function QuickChoices({ state, keep, onKeys }: { state: SettingsState; keep: Keep; onKeys: () => void }) {
  const id = useId();
  const choose = (change: Partial<Decide>) => { const decide = { ...state.decide, ...change }; keep(() => saveSettings({ decide }), (s) => ({ ...s, decide })); };
  return (
    <>
      <p className="small muted">Gemini Decision answers these in a fraction of a second.</p>
      {Object.values(state.decide).some(Boolean) && <NeedsGoogle state={state} onKeys={onKeys} />}
      {(Object.keys(DECIDE_TEXT) as (keyof Decide)[]).map((d) => (
        <div key={d} className="set-row">
          <Tile icon={DECIDE_ICON[d]} />
          <span id={`${id}-${d}`}>{DECIDE_TEXT[d].title}<span className="muted small">{DECIDE_TEXT[d].does}</span></span>
          <label className="toggle">
            <input type="checkbox" role="switch" aria-labelledby={`${id}-${d}`} checked={state.decide[d]} disabled={!state.editable} onChange={(e) => choose({ [d]: e.target.checked })} />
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
      <PickOne icon="theme" name="theme" title="Theme" options={THEMES} value={themePref} onPick={onThemePref} />
      <h3>Chats</h3>
      <p className="muted small">Kept in this browser only.</p>
      <button type="button" className="set-row" onClick={save}><Tile icon="download" /><span>Save a copy</span></button>
      <button type="button" className="set-row" onClick={() => chooser.current!.click()}><Tile icon="undo" /><span>Put a copy back</span></button>
      <input ref={chooser} type="file" hidden accept=".json,application/json" onChange={(e) => { const f = e.target.files?.[0]; if (f) void putBack(f); e.target.value = ""; }} />
      {chats > 0 && (sure
        ? <div className="set-row confirm-danger" role="alert"><span>Delete {chats === 1 ? "the chat" : `all ${chats} chats`}?</span><span className="set-acts">
            <button type="button" className="btn btn-sm" autoFocus onClick={() => setSure(false)}>Keep</button>
            <button type="button" className="btn btn-danger btn-sm" onClick={() => { setSure(false); onClearChats(); }}>Delete</button></span></div>
        : <button type="button" className="set-row row-danger" onClick={() => setSure(true)}><Tile icon="trash" /><span>Delete all chats</span></button>)}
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
      <button type="button" className="set-row" disabled={busy} onClick={() => void out()}><Tile icon="close" /><span>{busy ? "Signing out…" : "Sign out"}</span></button>
      {problem && <Notice compact>{problem}</Notice>}
    </>
  );
}

/** Which model does what. With a `role`, the models to choose from for it. */
function Models({ state, keep, busy, role, onRole }: { state: SettingsState; keep: Keep; busy: boolean; role: Role | null; onRole: (r: Role | null) => void }) {
  const [models, setModels] = useState(knownModels);
  async function list(refresh = false) {
    try { setModels(await loadModels(refresh)); }
    catch (e) { setModels({ models: [], source: "offline", error: `The list of models couldn't be loaded (${(e as Error).message}).` }); }
  }
  useEffect(() => { void list(); }, []);
  const nameOf = (id: string) => (models?.models.find((m) => m.id === id) ?? state.recommended.find((p) => p.id === id))?.name.replace(/^[^:]+: /, "") ?? id;
  const off = !state.editable;
  const choose = (role: Role, c: { model: string; thinking: Thinking } | null) => keep(() => saveSettings({ [role]: c }), (s) => ({
    ...s, roles: { ...s.roles, [role]: c ? { ...c, source: "settings" } : { ...s.roles[FOLLOWS[role]!], source: FOLLOWS[role]! } } }));
  const chosen = ROLES.some((r) => state.roles[r].source === "settings") || state.charts !== "voice";

  return (
    <>
      {!state.editable && <p className="small muted">Only the computer running the server can change these.</p>}
      {role ? <RolePicker role={role} current={state.roles[role]} picks={state.recommended} models={models} disabled={off} onRefresh={() => void list(true)}
        onChange={(c) => choose(role, c)} /> : <>
        {state.mode !== "openrouter" && <p className="small">{state.keys.openrouter.source ? "Demo mode is forced (INTELLIGENT_UI_DEMO=1), so visuals are samples." : "Visuals are samples until you add an OpenRouter key."}</p>}
        {state.problems.map((p) => <Notice key={p} tone="warn" compact>{p}</Notice>)}
        {ROLES.map((r) => (
          <Fragment key={r}>
          {r === "visuals" && <h3>Visuals, easiest first</h3>}
          <button type="button" className="set-row" data-role={r} onClick={() => onRole(r)}>
            <Tile kind={ROLE_KIND[r]} />
            <span>{ROLE_TEXT[r].title}<span className="muted small">{ROLE_TEXT[r].does}</span></span>
            <span className="set-value"><span>{state.roles[r].source === FOLLOWS[r] ? sameAs(r) : nameOf(state.roles[r].model)}</span><Icon name="right" size={16} /></span>
          </button>
          </Fragment>
        ))}
        <PickOne icon="table" name="charts" title="Charts and tables" does={CHARTS_TEXT[state.charts].does} options={labelled(CHARTS_TEXT)} value={state.charts} off={off} onPick={(charts) => keep(() => saveSettings({ charts }), (s) => ({ ...s, charts }))} />
        {state.editable && chosen && <button type="button" className="link small set-reset" disabled={busy} onClick={() => keep(resetSettings)}>Use the defaults</button>}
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
      {warning && <Notice tone="warn" compact>{warning}</Notice>}
      <SelectRow icon="model" title="Thinking" does={now && !now.levels.includes("off") && now.levels.length ? "This model can't turn it off" : "Slower, sometimes better"} value={current.thinking} off={disabled}
        options={(Object.keys(THINKING_TEXT) as Thinking[]).filter((t) => t === "auto" || t === current.thinking || !now || now.levels.includes(t))
          .map((t) => [t, `${THINKING_TEXT[t]}${t === "auto" && now?.default_level ? ` (${now.default_level})` : ""}`])}
        onPick={(thinking) => onChange({ model: current.model, thinking })} />
      <div className="model-tools">
        <label className="search"><Icon name="search" size={16} /><span className="sr-only">Search models, or type the id of any</span>
          <input type="search" placeholder="Search" value={query} spellCheck={false} autoCapitalize="off" onChange={(e) => setQuery(e.target.value)} /></label>
        <Menu label="Order of the list">
          {SORTS.map(([value, label]) => <Choice key={value} icon={value === sort ? "check" : "sort"} onClick={() => setSort(value)}>{label}</Choice>)}
          <Choice icon="retry" onClick={onRefresh}>Load the list again</Choice>
        </Menu>
      </div>
      {models?.error && <Notice tone="warn" compact>{models.error}</Notice>}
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
