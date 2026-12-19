import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type DragEvent } from "react";
import { flushSync } from "react-dom";
import { probeServer, routes, type AgentStep } from "voice-agent";
import { useVoiceAgent, type UseVoiceAgent } from "voice-agent/react";
import { AGENT_MAX_CHARS, APP_FILE_CHARS, APPS_MAX_CHARS, LIMITS, SPEC_CHARS, askUserTool, changeVisualTool, screenContext, showVisualTool, systemFor, type DrawRequest, type Made, type OnScreen, type Picked } from "./agent.ts";
import { attach, readFile, type Attached } from "./attach.ts";
import { Before } from "./Before.tsx";
import { channelTools, Desk, now as timeNow, aboutChannels, actionsOf, STEADY, type Ask, type Handed } from "./channels.ts";
import { asksBack, changedSomething, claimsDone, nothingRan } from "./claims.ts";
import { Chats, chatsOf, dayOf } from "./Chats.tsx";
import { Wordmark } from "./Logo.tsx";
import { numbersIn } from "./check-numbers.ts";
import { CompareWith } from "./CompareWith.tsx";
import { Composer } from "./Composer.tsx";
import { Draft } from "./draft.ts";
import { late } from "./late.tsx";
import { aboutApp, appTools, changeConnector, checkConnector, getConnectors, type Asking as AskingApp, type Connector, type ConnectorList } from "./connectors.ts";
import { change, namesIn, partLabel, partsOf, type Change } from "./edit-spec.ts";
import { changesIn, entriesFrom, langOf, nameOf, outdated, ownerOf, placesOf, showVersion, touch, unanswered, withVersion, without, type Entry, type Item, type Work } from "./entries.ts";
import { fetchHealth, type Health } from "./health.ts";
import { Icon, IconButton, Kind } from "./icons.tsx";
import { keepFocus } from "./keep-focus.ts";
import { checkDrawing, checksDrawings } from "./decide.ts";
import { pictureOf } from "./save-image.ts";
import { getMemory, memoryTools, relevantNotes, rememberedIn, type Memory } from "./memory.ts";
import { glide, leave, notice, travel, type Places } from "./motion.ts";
import { noteHeights, turnPage } from "./near.ts";
import { loadSettings } from "./settings-client.ts";
import { getReady } from "./registry.tsx";
import { PickBar } from "./PickBar.tsx";
import { loadTalks, saveTalks, type Saved, type Store } from "./saved.ts";
import { mine } from "./space.ts";
import { newId, Sketches } from "./sketches.ts";
import type { Page } from "./SettingsDialog.tsx";
import { copyText, type AnySpec } from "./spec-text.ts";
import { MAX_TEXT, visualizeText, type KindHint } from "./text-client.ts";
import { Notice } from "./Notice.tsx";
import { Toast } from "./Toast.tsx";
import { ThemeContext, useThemePref } from "./theme.ts";
import { partName } from "./kinds.ts";
import { onPlaying } from "./playing.ts";
import { TurnView, type Beside, type Doing } from "./Turn.tsx";
import { useDialog } from "./use-dialog.ts";
import { useScroll, visualsInView } from "./use-scroll.ts";
import { alikeIn, useNarrow, useSame, useSettled } from "./use-settled.ts";
import { validateSpec } from "./validate.ts";
import { ReplyNet } from "./WholePage.tsx";

const SettingsDialog = late(async () => (await import("./SettingsDialog.tsx")).SettingsDialog);

/** One for each way of answering. Without the AI, only the ones with a `kind` work. */
const EXAMPLES: { text: string; kind: KindHint }[] = [
  { text: "Show a flight from Delhi to Tokyo on the globe", kind: "globe" },
  { text: "What stands out? Signups: Jul 120, Aug 180, Sep 240, Oct 310, Nov 390", kind: "bar_chart" },
  { text: "लोन की EMI निकालने का कैलकुलेटर बनाओ", kind: "widget" },
  { text: "What does a caffeine molecule look like?", kind: "molecule" },
  { text: "Play Twinkle Twinkle and show me the notes", kind: "score" },
];
const SHORT_QUESTION = 200;
const HISTORY_TURNS = 30;
const TOOL_ROUNDS = 8;   // look up, act, and draw, in more than one app
const TOOL_TOKENS = 4000;   // a table of about a hundred rows
const DRAFT = "iui-draft";
const DRAFT_FILE = "iui-draft-file";
const PLACE = "iui-place";
const SIDE = "iui-side";
const HANDED = "iui-handed";
const KEEP_HANDED = 60;
const SHOW_HANDED = 5;
const RECENT_CHATS = 5;
const HANDED_CHARS = 200;
const LOOK_AGAIN_MS = 5000;   // for a server that is not running
const BEFORE = "before";
const SAVE_MS = 250;     // after the last change
const NONE: never[] = [];
const QUIET_MS = 1500;
const REST_MS = 60;
const WARM_MS = 150_000;   // half of KEEP_OPEN in server/app/spec_writer.py
const sameChats = alikeIn<Entry>("order", "talk", "name", "question", "at", "channel", "pending");
const sameVisuals = alikeIn<Item>("id", "component", "removed", "order", "touched", "at", "streaming", "failed");
const POINTED = "iui-pointed";
const PART_NAME: Record<string, string> = { bar_chart: "bar", line_chart: "point", table: "row", diagram: "box", map: "pin", code: "line" };

interface Place { talk: number; nth: number; end: boolean }
interface Start extends Saved { store: Store; draft: string; file: Attached | null; pointed: boolean; side: boolean; problem: string; at?: Entry; end: boolean; handed: Handed[] }
function readSaved(): Start {
  const lost: string[] = [];
  function kept<T>(store: Storage, key: string, what: string): T | null {
    try { return JSON.parse(store.getItem(key) ?? "null") as T | null; } catch { lost.push(what); return null; }
  }
  try {
    const { entries, items, damaged, ...store } = loadTalks();
    const place = kept<Place>(sessionStorage, PLACE, "Where you were");   // in this tab
    const file = kept<Attached>(sessionStorage, DRAFT_FILE, "The file you had added");
    const handed = kept<Handed[]>(localStorage, mine(HANDED), "What the channels did for Main") ?? [];
    const there = entries.filter((e) => e.talk === place?.talk);
    return {
      entries, items, store, draft: sessionStorage.getItem(DRAFT) ?? "", file, pointed: !!localStorage.getItem(mine(POINTED)),
      side: localStorage.getItem(mine(SIDE)) !== "off", at: there[place?.nth ?? 0] ?? there.at(-1), end: !!place?.end, handed,
      problem: [damaged ? `${damaged === 1 ? "One earlier chat" : `${damaged} earlier chats`} couldn't be read. The others are here.` : "", ...lost.map((what) => `${what} couldn't be read.`)].filter(Boolean).join(" "),
    };
  } catch (e) {
    return { entries: [], items: [], store: { seen: new Map(), written: new Map() }, draft: "", file: null, pointed: false, side: true, end: false, handed: [], problem: `Earlier chats couldn't be read (${(e as Error).message}).` };
  }
}

/** A server error without its code and full stop, to go inside a sentence. */
function promised<T>() {
  let ends!: { resolve: (value: T) => void; reject: (e: Error) => void };
  const promise = new Promise<T>((resolve, reject) => { ends = { resolve, reject }; });
  return { promise, ...ends };
}
const plain = (why: string) => why.replace(/^Error code: \d+ - /, "").replace(/\.+$/, "");

const CAN_CHARS = 300;
/** What a channel's app can do, cut between two of its tools. */
function canSay(titles: string[]): string {
  if (!titles.length) return "All its tools are switched off under Connectors.";
  let said = titles[0];
  for (const t of titles.slice(1)) {
    if (said.length + t.length + 2 > CAN_CHARS) return `It can: ${said}, and more.`;
    said += `, ${t}`;
  }
  return `It can: ${said}.`;
}

interface PickedParts { item: string; names: string[] }
type Extra = Pick<Entry, "name" | "about" | "choices" | "note" | "file" | "at" | "work">;
interface Asking { kind?: KindHint; parts?: PickedParts | null; file?: Attached; words?: string }   // `words`: the visual it is to describe again
/** Messages being replaced by a new one: out of sight now, gone for good once it has a good answer. `by` is the new one. */
interface Swap { hide: number[]; items: Map<string, Item>; by?: number }

export function App() {
  const [pref, setPref, theme] = useThemePref();
  const themeNow = useRef(theme);
  themeNow.current = theme;
  const [health, setHealth] = useState<Health | null | undefined>(undefined);
  const [online, setOnline] = useState(navigator.onLine);
  const [saved] = useState(readSaved);
  const [draft] = useState(() => new Draft(saved.draft));
  const [file, setFile] = useState(saved.file);            // goes along with the next question
  const [replacing, setReplacing] = useState<number | null>(null);   // the message being edited
  const [items, showItems] = useState<Item[]>(saved.items); // oldest first
  const [direct, setDirect] = useState<Entry[]>([]);       // answered by a visual alone, without the agent
  const [past, setPast] = useState<Entry[]>(saved.entries); // everything asked before the agent's current thread
  const [extras, setExtras] = useState<Record<number, Extra>>({});
  const [gone, setGone] = useState<ReadonlySet<number>>(new Set());   // deleted or replaced
  const [swap, setSwap] = useState<Swap | null>(null);
  const [view, setView] = useState<number | null>(null);   // another chat, opened while one is being answered
  const [picked, setPicked] = useState<PickedParts | null>(null);
  const [pointed, setPointed] = useState(saved.pointed);
  const [beside, setBeside] = useState<{ to: string; with: string } | null>(null);   // a second visual to compare with, or BEFORE
  const [choosing, setChoosing] = useState<string | null>(null);   // the visual a second one is being chosen for
  const [undo, setUndo] = useState<{ text: string; run: () => void; at: number; chats?: number } | null>(null);
  const [note, setNote] = useState("");
  const [big, setBig] = useState("");                      // the visual that fills the screen
  const input = useRef<HTMLTextAreaElement>(null);
  const focusNext = useRef(false);                         // leaving it goes to the text box
  useEffect(() => { if (!big && focusNext.current) { focusNext.current = false; input.current?.focus(); } }, [big]);
  const [dropping, setDropping] = useState(false);
  const [problems, setProblems] = useState<Record<string, string>>({ read: saved.problem });   // what is wrong now, by what it is about
  const wrong = useCallback((about: "apps" | "memory" | "handed" | "kept" | "draft" | "save", why = "") => setProblems((prev) => ((prev[about] ?? "") === why ? prev : { ...prev, [about]: why })), []);
  const [panel, setPanel] = useState<"chats" | "settings" | null>(null);
  const [leaving, setLeaving] = useState<string | null>(null);
  const [page, setPage] = useState<Page | null>(null);      // of the settings
  const settings = useCallback((at: Page | null = null) => { setPage(at); setPanel("settings"); }, []);
  const [apps, setApps] = useState<ConnectorList | null>(null);
  const asking = useRef(new Map<string, AskingApp>());       // all that each action waiting for a yes would do, by its question
  const [memory, setMemory] = useState<Memory | null>(null);
  const [chosen, setChosen] = useState(saved.at?.channel ?? "");   // the channel a new chat starts in ("" is Main)
  const talkIn = useRef(chosen);                           // the channel of the chat the agent is in
  const [handed, setHanded] = useState(saved.handed);      // what Main had the channels do, the last one last
  const [waits, setWaits] = useState<{ asks: Ask[]; busy: boolean }>({ asks: [], busy: false });
  const news = useRef<string[]>([]);                       // what happened after a button, for Main's next question
  const [side, setSide] = useState(saved.side);
  const narrow = useNarrow("(max-width: 900px)");
  const scroll = useScroll();
  const drawing = useRef(new Map<AbortController, string>());   // visuals being written, with their id once picked
  const agentNow = useRef<UseVoiceAgent>(null);
  const itemsNow = useRef(items);
  const onScreen = useRef<() => (OnScreen & { talk: number })[]>(() => []);
  const about = useRef<{ inView: string[]; picked: PickedParts | null; file?: Attached } | null>(null);   // how things were when a question was typed
  const lastPicked = useRef<PickedParts | null>(null);
  const asked = useRef<PickedParts | null>(null);          // what the last typed question was about, to ask it again
  const before = useRef<Entry[]>([]);                      // this chat's messages the agent does not remember itself
  const opened = useRef(saved.at?.talk ?? 0);              // an earlier chat the user went back to
  const talk = useRef(opened.current);
  const editing = useRef<string | null>(null);             // the visual whose data is being edited by hand
  const entriesNow = useRef<Entry[]>([]);
  const rewording = useRef<string | null>(null);           // the visual the next question is to describe again
  const replacingNext = useRef(false);                     // the next question takes the place of hidden ones

  const [looking, setLooking] = useState(false);
  const refreshHealth = useCallback(() => { setLooking(true); void fetchHealth().then((h) => { setHealth(h); setLooking(false); }); }, []);
  useEffect(refreshHealth, [refreshHealth]);
  useEffect(() => {   // typing after a pause: the server opens its connections again before the question comes
    let last = Date.now();
    return draft.subscribe(() => { if (Date.now() - last > WARM_MS) { last = Date.now(); refreshHealth(); } });
  }, [draft, refreshHealth]);
  useEffect(() => {
    if (health !== null) return;
    const t = setInterval(() => void fetchHealth().then((h) => h && setHealth(h)), LOOK_AGAIN_MS);
    return () => clearInterval(t);
  }, [health]);
  // What is known of the apps shows at once; then each is asked whether that still holds.
  const refreshApps = useCallback(async (ask = false) => {
    try {
      const now = await getConnectors();
      setApps(now); wrong("apps");
      const on = ask ? now.connectors.filter((c) => c.on) : [];
      if (!on.length) return;
      // One app that can't be reached says so in its own row; the others show what they are as soon as they answer.
      await Promise.allSettled(on.map((c) => checkConnector(c.id).then(setApps)));
      setApps(await getConnectors());
    } catch (e) { wrong("apps", `Your connectors couldn't be loaded (${(e as Error).message}).`); }
  }, [wrong]);
  const turnOn = (c: Connector) => void changeConnector(c.id, { on: true }).then(setApps).catch((e) => wrong("apps", `${c.name} couldn't be switched on (${(e as Error).message}).`));
  const refreshMemory = useCallback(() => { getMemory().then((m) => { setMemory(m); wrong("memory"); }).catch((e) => wrong("memory", `What is remembered couldn't be loaded (${(e as Error).message}).`)); }, [wrong]);
  useEffect(() => {   // what is likely to be wanted next comes while the page is quiet
    const t = setTimeout(() => {
      void getReady(); void SettingsDialog.get();
      loadSettings().catch((e) => console.warn("The settings couldn't be loaded ahead of time:", e));
    }, QUIET_MS);
    return () => clearTimeout(t);
  }, []);
  useEffect(() => { if (health && online) { void refreshApps(true); refreshMemory(); } }, [!!health, online]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const on = () => setOnline(navigator.onLine);
    window.addEventListener("online", on); window.addEventListener("offline", on);
    return () => { window.removeEventListener("online", on); window.removeEventListener("offline", on); };
  }, []);

  /** The one way visuals change, so a tool that runs between two renders still sees the newest ones. */
  const setItems = useCallback((next: (prev: Item[]) => Item[]) => { itemsNow.current = next(itemsNow.current); showItems(itemsNow.current); }, []);
  const patch = useCallback((id: string, to: Partial<Item> | ((it: Item) => Item)) =>
    setItems((prev) => prev.map((x) => (x.id !== id ? x : typeof to === "function" ? to(x) : { ...x, ...to }))), [setItems]);

  /** The file that goes with a question: its own, or the last one before it in the conversation. */
  function fileAt(order: number): Attached | undefined {
    if (about.current?.file) return about.current.file;
    const all = entriesNow.current.filter((e) => !e.gone);
    const own = all.find((e) => e.order >= order);
    return all.filter((e) => e.talk === (own?.talk ?? talk.current) && e.order <= (own?.order ?? Infinity) && e.file).at(-1)?.file;
  }
  /** Everything the visual writer gets besides the request itself. */
  function dataFor(req: DrawRequest, order: number, now = ""): string {
    const f = req.withFile ? fileAt(order) : undefined;
    return [now, req.data, f && `The file "${f.name}":\n${f.text}`].filter(Boolean).join("\n\n").slice(0, MAX_TEXT);
  }

  /** How much the agent has written of the reply it is on. */
  function writtenNow(): number {
    const now = agentNow.current!.agent.state().turns.at(-1);
    return now?.role === "assistant" && now.pending ? now.text.length : 0;
  }

  /** Streams one visual in, or draws one `again` in its old place. `picked` settles once its type is known; `failure` once it has ended. */
  function start(req: DrawRequest, order: number, again?: Item) {
    const ctrl = new AbortController();
    const after = writtenNow();
    drawing.current.set(ctrl, again?.id ?? "");
    if (again) patch(again.id, { req, streaming: true, spec: undefined, failed: undefined });
    const settle = promised<Picked | null>();
    const failure = (async () => {
      let id = again?.id ?? "";
      let begun = false;
      const why = await write({ ...req, data: dataFor(req, order) }, ctrl, (component, visual_id) => {
        begun = true;
        if (again) patch(id, { component });
        else {
          id = visual_id;
          drawing.current.set(ctrl, id);
          setItems((prev) => [...prev, { id, order, req, component, spec: undefined, streaming: true, after }]);
        }
        settle.resolve({ id, component });
      }, (spec) => patch(id, { spec }), () => settle.resolve(null), !!again);
      if (id) patch(id, { streaming: false, ...(why && { failed: why }), ...(again && !begun && { component: again.component, spec: again.spec }) });
      const made = itemsNow.current.find((it) => it.id === id);
      if (!why && (made?.component === "drawing" || made?.component === "animation")) {
        checkDrawn(id, req, order).catch((e) => setExtras((prev) => ({ ...prev, [order]: { ...prev[order], note: `The drawing couldn't be checked: ${plain((e as Error).message)}.` } })));
      }
      settle.reject(new Error(why));   // does nothing when a type was picked
      return why;
    })();
    return { picked: settle.promise, failure };
  }

  const [sketches] = useState(() => new Sketches({ add: (item) => setItems((prev) => [...prev, item]), show: patch, order: () => askedNow(), written: writtenNow }));
  /** Shows what the agent wrote, or gives it to the visual writer when that isn't a whole visual. */
  function place(req: DrawRequest, order: number, { call, spec }: Made): Promise<Picked | null> {
    const id = sketches.take(call);
    const sketch = itemsNow.current.find((it) => it.id === id);
    if (sketch?.removed) return Promise.resolve({ id: sketch.id, component: sketch.component! });
    if (!spec) return start(req, order, sketch && { ...sketch, req }).picked;
    const whole: Item = { id: newId(), order, ...sketch, req, component: spec.component, spec, streaming: false, after: writtenNow() };
    setItems((prev) => (sketch ? prev.map((it) => (it.id === sketch.id ? whole : it)) : [...prev, whole]));
    return Promise.resolve({ id: whole.id, component: spec.component });
  }

  /** Runs one request to the visual writer. Resolves with what went wrong, or "". */
  async function write(req: DrawRequest, ctrl: AbortController, onType: (component: string, id: string) => void,
    onSpec: (spec: unknown) => void, onNone: () => void, noneIsWrong: boolean): Promise<string> {
    let ended = false;
    let why = "";
    let newest: { spec: unknown } | undefined;
    let frame = 0;
    const draw = () => { cancelAnimationFrame(frame); frame = 0; if (newest) onSpec(newest.spec); newest = undefined; };
    try {
      await visualizeText(req, (m) => {
        if (m.type === "picked") onType(m.component, m.visual_id);
        if (m.type === "none") { onNone(); if (noneIsWrong) why = "no visual fits this"; }
        if (m.type === "error") why = plain(m.message);
        if (m.type === "done" || m.type === "none" || m.type === "error") ended = true;
      }, (spec) => { newest = { spec }; frame ||= requestAnimationFrame(draw); }, ctrl.signal);
      if (!ended) why = "the connection closed early";
    } catch (e) {
      why = ctrl.signal.aborted ? "Stopped" : `the connection failed (${plain((e as Error).message)})`;
    }
    draw();
    drawing.current.delete(ctrl);
    return why;
  }

  /** Gemini Decision looks at a finished drawing, when Settings asks for that; a poor one is drawn once more with what is wrong in it. */
  async function checkDrawn(id: string, req: DrawRequest, order: number) {
    if (!(await checksDrawings())) return;
    await new Promise(requestAnimationFrame);
    const svg = document.getElementById(`figure-${id}`)?.closest(".figure")?.querySelector<SVGSVGElement>("svg.picture");
    if (!svg) return;   // removed meanwhile
    const { looks_right, reason } = await checkDrawing(await pictureOf(svg, themeNow.current), req.text);
    if (!looks_right) redrawAs({ ...req, text: `${req.text}\n\nA look at the finished picture found this wrong: ${reason} Draw it again with that put right.` }, order, id, {}).catch(() => {});   // the visual itself says what went wrong
  }

  /** The visual the agent wants to change, when it can be changed now. */
  function changeable(id: string): Item {
    const item = itemsNow.current.find((it) => it.id === id && !it.removed);
    if (!item) throw new Error(`There is no visual ${id}. The ids are in page_context.`);
    if (item.streaming || item.changing !== undefined) throw new Error("That visual is still being drawn. Tell the user to wait for it.");
    if (editing.current === id) throw new Error("The user is editing its data right now. Tell them to save or cancel that first.");
    return item;
  }

  /** Draws a new version of a visual. The one on the page stays until the new one is whole. */
  function redrawAs(req: DrawRequest, order: number, id: string, { spec: ready }: Made) {
    const item = changeable(id);
    if (ready && JSON.stringify(item.spec).length < SPEC_CHARS) {   // the agent only saw the start of a longer one
      patch(id, (it) => withVersion(it, { component: ready.component, spec: ready, req, what: "Redrawn", by: order }));
      return Promise.resolve({ id, component: ready.component });
    }
    const ctrl = new AbortController();
    drawing.current.set(ctrl, id);
    patch(id, { changing: order });
    const now = `The current version. Change only what was asked and copy the rest exactly:\n${JSON.stringify({ ...(item.spec as object), found: undefined })}`;   // the server looks things up again, and a road or a molecule would leave no room
    const full = { ...req, data: dataFor(req, order, now.length < MAX_TEXT ? now : "") };
    const settle = promised<Picked | null>();
    void (async () => {
      let made: { component?: string; spec: unknown } = { spec: undefined };
      let why = await write(full, ctrl, (component) => { made = { ...made, component }; settle.resolve({ id, component }); },
        (spec) => { made = { ...made, spec }; }, () => settle.resolve(null), true);
      if (!why && made.component !== "widget" && !validateSpec(made.spec).ok) why = "part of it didn't arrive";
      patch(id, (it) => (why ? { ...it, changing: undefined } : withVersion({ ...it, changing: undefined }, { ...made, req, what: "Redrawn", by: order })));
      if (why) {
        const note = why === "Stopped" ? "The change was stopped. The visual is as it was." : `That change didn't work: ${why}. The visual is as it was.`;
        setExtras((prev) => ({ ...prev, [order]: { ...prev[order], note } }));
      }
      settle.reject(new Error(why));
    })();
    return settle.promise;
  }

  /** Changes a visual without drawing it again. `by` is the question that asked for it, when one did. */
  function changeItem(id: string, kind: Change | "undo", names: string[], title = "", by?: number) {
    const item = changeable(id);
    if (kind === "undo") {
      const at = item.at ?? 0;
      if (!item.versions || at === 0) throw new Error("It has no earlier version.");
      const what = `Undone: ${item.versions[at].what}`;
      patch(id, (it) => touch(showVersion(it, at - 1), by));
      return { what, spec: item.versions[at - 1].spec };
    }
    const valid = validateSpec(item.spec);
    if (!valid.ok) throw new Error("Only finished charts, tables and maps can be changed this way. Use show_visual with replaces.");
    const { spec, marked, what } = change(valid.spec, kind, names, title);
    const left = new Set(namesIn(spec));
    patch(id, (it) => withVersion(it, {
      component: spec.component, spec, req: it.req, typed: it.typed, what, by, marked: marked ?? it.marked?.filter((n) => left.has(n)),
    }));
    setPicked(null);
    return { what, spec };
  }

  const askedNow = () => {
    const turns = agentNow.current!.agent.state().turns;
    return (turns.filter((t) => t.role === "user").at(-1) ?? turns[0])?.id ?? 0;
  };
  const connectors = useMemo(() => apps?.connectors ?? [], [apps]);
  const titles = useMemo(() => new Map(connectors.flatMap((c) => c.tools.map((t) => [t.agent_name, `${c.name}: ${t.title}`] as const))), [connectors]);
  const deskPage = useRef({ connectors, memory });
  deskPage.current = { connectors, memory };
  const [desk] = useState((): Desk => new Desk({
    connectors: () => deskPage.current.connectors,
    remembered: (id) => rememberedIn(id, deskPage.current.memory?.notes ?? []),
    work: (order, w: Work) => setExtras((prev) => {
      const had = prev[order]?.work ?? [];
      return { ...prev, [order]: { ...prev[order], work: had.some((x) => x.id === w.id) ? had.map((x) => (x.id === w.id ? w : x)) : [...had, w] } };
    }),
    changed: () => setWaits({ asks: desk.asks(), busy: desk.busy() }),
    handed: (h) => setHanded((prev) => [...prev, h].slice(-KEEP_HANDED)),
    failed: () => void refreshApps(),
    words: () => lastWords(),
    settled: (call, result) => agentNow.current!.agent.settle(call, result),
  }));
  useEffect(() => {
    try { localStorage.setItem(mine(HANDED), JSON.stringify(handed)); wrong("handed"); } catch (e) { wrong("handed", `What the channels did isn't being kept: ${(e as Error).message}`); }
  }, [handed, wrong]);
  const known = (id: string | undefined) => (id && (!apps || connectors.some((c) => c.id === id)) ? id : "");   // the chats of an app that was removed are in Main
  const channelOf = (e: Entry) => known(e.channel);
  if (apps && talkIn.current !== known(talkIn.current)) talkIn.current = "";
  const app = connectors.find((c) => c.id === talkIn.current);
  const own = useMemo(() => (app ? appTools([app], (question, a) => { asking.current.set(question, a); }, () => void refreshApps()) : []), [app, refreshApps]);
  const hasApps = !!app || connectors.some((c) => c.on);
  const doneHere = () => entriesNow.current.filter((e) => e.talk === talk.current && !e.gone).flatMap(changesIn).map((d) => d.what).slice(-KEEP_HANDED);
  const lastWords = () => agentNow.current!.agent.state().turns.filter((t) => t.role === "user").at(-1)?.text ?? "";
  /** The answer says that something was done, and nothing was. */
  const onlyWords = (text: string, steps: AgentStep[] = []) => hasApps && claimsDone(text) && !changedSomething(steps) && !desk.changed(askedNow())
    && !(asksBack(lastWords()) && doneHere().length);
  const agent = useVoiceAgent({
    system: () => systemFor(before.current, app ? `You are in the ${app.name} channel. For another app, the user asks in Main or in its own channel. For a visual of this app's figures, copy them exactly and set origin to apps.\n${app.on ? aboutApp(app) : `The user switched ${app.name} off under Connectors, so you can't use it.`}` : aboutChannels(connectors),
      memory?.chosen ? "" : rememberedIn(talkIn.current, memory?.notes ?? [])),
    maxHistory: HISTORY_TURNS,
    maxToolRounds: TOOL_ROUNDS,
    maxTokens: { tools: TOOL_TOKENS },
    limits: LIMITS,
    ...(app && { temperature: STEADY }),
    confirmInWords: false,
    plainYes: true,
    check: (text, steps) => (onlyWords(text, steps) ? nothingRan(doneHere()) : undefined),
    onAnswer: (turn) => {
      if (turn.error || turn.stopped || !onlyWords(turn.text, turn.steps)) return;
      const order = askedNow();
      setExtras((prev) => ({ ...prev, [order]: { ...prev[order], note: "This reply changed nothing in your apps, whatever it says." } }));
    },
    onToolDraft: (draft) => sketches.hear(draft),
    context: async () => {
      const question = lastWords();
      // Read before waiting for the notes: the page forgets what was picked once the question shows.
      const inView = about.current?.inView ?? visualsInView();
      const parts = about.current ? about.current.picked : lastPicked.current;
      const shown = onScreen.current().filter((it) => it.talk === talk.current || it.id === beside?.with);
      const file = fileAt(Infinity);
      const lately = app ? handed.filter((h) => h.channel === app.id).slice(-SHOW_HANDED).map((h) => `- ${h.task.slice(0, HANDED_CHARS)} → ${h.result.slice(0, HANDED_CHARS)}`) : [];
      const heard = agentNow.current!.agent.session.isLive() ? "" : await desk.hear(question, askedNow());
      const told = [`It is now ${timeNow()}.`, ...(heard ? [heard] : []), ...news.current.splice(0), ...(lately.length ? ["Done here for Main lately:", ...lately] : [])].join("\n");
      const notes = memory?.chosen ? rememberedIn(talkIn.current, await relevantNotes(question, talkIn.current)) : "";
      return `${told}\n${notes && `${notes}\n`}` + screenContext(shown.map((it) => ({ ...it, viewing: inView.includes(it.id), ...(parts?.item === it.id && { picked: parts.names }) })), file, app ? APP_FILE_CHARS : undefined);
    },
    tools: [
      showVisualTool((req, replaces, made) => (replaces ? redrawAs(req, askedNow(), replaces, made) : place(req, askedNow(), made)), health?.charts !== "visuals"),
      changeVisualTool((id, kind, names, title) => changeItem(id, kind, names, title, askedNow())),
      askUserTool((choices) => { const order = askedNow(); setExtras((prev) => ({ ...prev, [order]: { ...prev[order], choices } })); }, () => agentNow.current!.on),
      ...(app ? own : channelTools(connectors, desk, askedNow, () => fileAt(Infinity))),
      ...(memory?.allowed ? memoryTools(talkIn.current, connectors, memory.notes, setMemory) : []),
    ],
  });
  agentNow.current = agent;
  useEffect(() => {
    if (agent.busy) return;
    for (const id of sketches.left()) {   // the agent was stopped, or gave up, before the call was whole
      if (itemsNow.current.find((it) => it.id === id)?.spec) patch(id, { streaming: false, failed: "Stopped" });
      else setItems((prev) => prev.filter((it) => it.id !== id));
    }
  }, [agent.busy, sketches, patch, setItems]);

  if (!agent.turns.length && !direct.length) talk.current = opened.current;
  else talk.current ||= Date.now();
  const [talkNow, talkInNow] = [talk.current, talkIn.current];
  const merged = useCallback((e: Entry): Entry => {   // an entry nothing was added to stays the same object
    const hidden = gone.has(e.order) || !!swap?.hide.includes(e.order);
    return extras[e.order] || hidden ? { ...e, ...extras[e.order], ...(hidden && { gone: true }) } : e;
  }, [extras, gone, swap]);
  const settled = useMemo(() => past.map(merged), [past, merged]);
  const pastOrders = useMemo(() => new Set(past.map((e) => e.order)), [past]);
  const entries = useMemo(() => {
    const current = [...entriesFrom(agent.turns, talkNow, talkInNow, titles), ...direct.map((e) => ({ ...e, talk: talkNow }))].sort((a, b) => a.order - b.order);
    return [...settled, ...current.map(merged)];
  }, [settled, agent.turns, direct, talkNow, talkInNow, merged, titles]);
  entriesNow.current = entries;
  const alive = useMemo(() => entries.filter((e) => !e.gone), [entries]);
  const now = talk.current ? alive.filter((e) => e.talk === talk.current) : [];
  const newest = now.at(-1);
  const open = view ?? talk.current;                       // the chat on the page
  const shown = open ? alive.filter((e) => e.talk === open) : [];
  const channel = shown.length ? channelOf(shown[0]) : known(chosen);   // the one on the page
  const working = agent.busy || waits.busy || direct.some((e) => e.pending) || items.some((it) => it.streaming || it.changing !== undefined);
  useEffect(() => { if (!working) setLeaving(null); }, [working]);
  before.current = now.filter((e) => pastOrders.has(e.order));

  const places = useMemo(() => new Map(items.map((it) => [it.id, placesOf(it, entries)])), [items, entries]);
  const homeOf = (it: Item) => places.get(it.id)?.home;
  const standing = useMemo(() => items.filter((it) => !it.removed && places.get(it.id)!.home), [items, places]);
  onScreen.current = () => standing.map((it) => ({ ...it, prompt: it.req.text, talk: homeOf(it)!.talk })).reverse();
  lastPicked.current = view === null ? picked : null;      // what is picked in another chat is not for this one
  const pickedItem = picked && items.find((it) => it.id === picked.item && !it.removed && !it.streaming);
  const pickedSpec = pickedItem && (pickedItem.spec as AnySpec | undefined);

  // A new question, typed or spoken: what was picked is now part of it.
  const seen = useRef(newest?.order);
  const flying = useRef<number | null>(null);              // the message that is leaving the text box
  useLayoutEffect(() => {
    if (!newest || newest.order <= (seen.current ?? -Infinity)) return;
    seen.current = newest.order;
    if (before.current.includes(newest)) return;   // an earlier chat was opened; nothing was asked
    const order = newest.order;
    const parts = about.current ? about.current.picked : lastPicked.current;
    const named = replacingNext.current ? entries.find((e) => swap?.hide.includes(e.order) && e.name)?.name : undefined;
    const item = parts && itemsNow.current.find((it) => it.id === parts.item);
    const sent = about.current?.file;
    if (rewording.current) patch(rewording.current, (it) => touch({ ...it, versions: it.versions?.map((v, i) => (i === it.at ? { ...v, words: order } : v)) }, order));
    rewording.current = null;
    flying.current = order;
    if (replacingNext.current) setSwap((s) => s && { ...s, by: order });
    replacingNext.current = false;
    setExtras((prev) => ({
      ...prev, [order]: { ...prev[order], at: Date.now(), ...(named && { name: named }), ...(item && !newest.direct && { about: partLabel(item.spec as AnySpec, parts.names) }), ...(sent && { file: sent }) },
    }));
    setPicked(null); setView(null);
    about.current = null;
    scroll.holdAt(order);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [newest?.order]);
  // Replaced messages go for good once the new one has a good answer. Otherwise they come back.
  useEffect(() => {
    if (!swap?.by || !newest || newest.order !== swap.by || newest.pending) return;
    setSwap(null);
    const by = newest.order;
    const back = () => putBack(swap);
    if (newest.error || newest.note || newest.stopped) return back();
    setGone((prev) => new Set([...prev, ...swap.hide]));
    setUndo({ text: swap.hide.length > 1 ? `${swap.hide.length} messages were replaced.` : "The earlier answer was replaced.",
      at: Date.now(), run: () => { setGone((prev) => new Set([...prev, by].filter((o) => !swap.hide.includes(o)))); back(); } });
  }, [newest?.order, newest?.pending, swap]);   // eslint-disable-line react-hooks/exhaustive-deps
  const putBack = ({ items: was }: Swap) => setItems((prev) => prev.map((it) => was.get(it.id) ?? it));
  useEffect(() => { turnPage(); setBeside(null); setPicked(null); setChoosing(null); }, [open]);
  // A chat that was already there opens at its end, or where this tab left it.
  const loading = useRef(true);
  useLayoutEffect(() => {
    if (shown.length && (view !== null || before.current.length === now.length)) scroll.holdAt(loading.current && saved.at && !saved.end ? saved.at.order : "end");
    loading.current = false;
  }, [open]);   // eslint-disable-line react-hooks/exhaustive-deps

  // What a channel asked is off once another question has been answered without a yes.
  useEffect(() => { if (newest && !newest.pending) desk.drop(newest.order); }, [newest?.order, newest?.pending]);   // eslint-disable-line react-hooks/exhaustive-deps

  const name = shown[0] && nameOf(shown[0]).replace(/\s+/g, " ").slice(0, 70);
  const title = name ? `${working ? "… " : ""}${name} | Intelligent UI` : "Intelligent UI";
  useEffect(() => { document.title = title; }, [title]);

  const still = (it: Item): Item => (it.streaming ? { ...it, streaming: false, failed: "Stopped" } : it.changing !== undefined ? { ...it, changing: undefined } : it);
  // Chats are written when nothing is moving, one at a time.
  function save(closing = false) {
    const kept = entries.filter((e) => !gone.has(e.order));   // replaced messages too, until the new one has its answer
    try {
      const moved = saveTalks({
        entries: closing ? kept.map((e) => (e.pending ? { ...e, pending: false, stopped: true } : e)) : kept,
        items: closing ? items.map((it) => still(swap?.items.get(it.id) ?? it)) : items,
      }, (it) => { const e = ownerOf(it, entries); return e && gone.has(e.order) ? undefined : e; }, saved.store);
      if (shown.length) {
        const inWindow = shown.findIndex((e) => (document.getElementById(`turn-${e.order}`)?.getBoundingClientRect().bottom ?? 0) > 100);
        const place: Place = { talk: moved.get(open) ?? open, nth: Math.max(0, inWindow), end: window.scrollY + window.innerHeight > document.documentElement.scrollHeight - 40 };
        sessionStorage.setItem(PLACE, JSON.stringify(place));
      } else sessionStorage.removeItem(PLACE);
      if (moved.size) {
        setPast((prev) => prev.map((e) => (moved.has(e.talk) ? { ...e, talk: moved.get(e.talk)! } : e)));
        opened.current = moved.get(opened.current) ?? opened.current;
        talk.current = moved.get(talk.current) ?? talk.current;
        setView((v) => (v === null ? v : moved.get(v) ?? v));
        setNote("This chat went on in another tab too. Both are kept.");
      }
      wrong("save");
    } catch (e) {
      wrong("save", (e as Error).name === "QuotaExceededError" ? "This browser has no room left, so new answers aren't being kept. Delete some old chats."
        : `New answers aren't being kept: ${(e as Error).message}`);
    }
  }
  const saveNow = useRef(save);
  saveNow.current = save;
  useEffect(() => {
    if (working) return;
    const t = setTimeout(() => saveNow.current(), SAVE_MS);
    return () => clearTimeout(t);
  }, [working, agent.turns, direct, past, items, gone, extras, open]);
  useEffect(() => {
    const on = () => saveNow.current(true);
    window.addEventListener("pagehide", on);
    return () => window.removeEventListener("pagehide", on);
  }, []);
  useEffect(() => {
    let t = 0;
    const keep = () => {
      clearTimeout(t);
      const text = draft.get();
      try {
        if (text) sessionStorage.setItem(DRAFT, text); else sessionStorage.removeItem(DRAFT);
        if (file) sessionStorage.setItem(DRAFT_FILE, JSON.stringify(file)); else sessionStorage.removeItem(DRAFT_FILE);
        wrong("draft");
      } catch (e) { wrong("draft", `Your unsent question isn't being kept: ${(e as Error).message}`); }
    };
    keep();
    const off = draft.subscribe(() => { clearTimeout(t); t = window.setTimeout(keep, SAVE_MS); });
    window.addEventListener("pagehide", keep);
    return () => { clearTimeout(t); off(); window.removeEventListener("pagehide", keep); };
  }, [draft, file, wrong]);

  /** Text to visual with no agent in between: demo mode, and when only the visual writer has a key. */
  const lastDirect = useRef(0);
  async function drawDirectly(question: string, kind: KindHint, demo: boolean) {
    const order = lastDirect.current = Math.max(lastDirect.current, ...entries.map((e) => e.order), ...agent.turns.map((t) => t.id)) + 0.001;
    const entry: Entry = { order, question, spoken: false, text: "", status: "Choosing a visual", pending: true, stopped: false, direct: kind, talk: 0, at: Date.now(), ...(talkIn.current && { channel: talkIn.current }) };
    setDirect((prev) => [...prev, entry]);
    const job = start({ text: question, kind, origin: demo ? "sample" : "user", withFile: true }, order);
    const type = await job.picked.catch(() => undefined);
    const why = type ? "" : await job.failure;
    setDirect((prev) => prev.map((e) => (e.order === order ? {
      ...e, pending: false, stopped: why === "Stopped",
      error: why && why !== "Stopped" ? `That didn't work: ${why}.` : undefined,
      note: type === null ? "No visual fits this. Try naming one, such as a table or a map." : undefined,
    } : e)));
  }

  /** Why nothing can be asked right now, or "". */
  async function blocked(): Promise<string> {
    if (!navigator.onLine) return "You're offline";
    if (talkIn.current && !apps) return "This channel's app is still loading";
    if (app && !app.on) return `${app.name} is switched off under Connectors`;
    if (health !== null) return "";
    const now = await fetchHealth();
    setHealth(now);
    return now ? "" : "The server can't be reached";
  }
  async function askIfPossible(raw: string, how?: Asking, first?: () => void) {
    const why = await blocked();
    if (why) return setNote(`${why}, so this wasn't asked.`);
    first?.();
    await ask(raw, how);
  }
  async function ask(raw: string, { kind = "auto", parts = picked, file, words }: Asking = {}) {
    let question = raw.trim();
    if (!question) return;
    if (question.length > (hasApps ? APPS_MAX_CHARS : AGENT_MAX_CHARS)) {   // the kit would cut it, so the whole text goes along as a file
      file = attach("Your text", file ? `${question}\n\n${file.text}` : question);
      question = question.split("\n")[0].slice(0, SHORT_QUESTION);
    }
    if (open !== talk.current) flushSync(() => enter(open));   // the agent must have this chat's channel and messages before it is asked
    rewording.current = words ?? null;
    about.current = { inView: visualsInView(), picked: parts, file };
    asked.current = parts;
    setNote(""); setUndo(null);
    if (matchMedia("(pointer: coarse)").matches) input.current?.blur();   // puts the phone's keyboard away
    void getReady();
    const here = talk.current;
    await probeServer();
    if (talk.current !== here) return draft.set(draft.get() || raw);   // the user went to another chat meanwhile
    const noAgent = routes().chat === "none";
    if (noAgent) return drawDirectly(question, kind, health?.mode === "demo");
    await agent.ask(question);
  }
  /** Sends what is in the text box. It stays there when it can't go. */
  const sending = useRef(false);
  async function send(typed: string) {
    if ((!typed.trim() && !file) || sending.current) return;
    sending.current = true;
    const why = await blocked().finally(() => { sending.current = false; });
    if (why) return setNote(`${why}, so this wasn't sent. It stays here${navigator.onLine ? "" : " until you are back"}.`);
    draft.set(""); setFile(null); setReplacing(null);
    const old = shown.find((e) => e.order === replacing);
    if (old) putAway(old);
    await ask(typed.trim() || (/\.\w+$/.test(file!.name) ? `What stands out in ${file!.name}?` : "What stands out in this text?"), { file: file ?? undefined });
  }
  /** Takes a message and all after it out of sight, with what they did to visuals, for a new one to take their place. */
  function putAway(from: Entry) {
    const hide = shown.filter((e) => e.order >= from.order);
    const orders = new Set(hide.map((e) => e.order));
    flushSync(() => enter(open));   // so the agent forgets them too
    const did = hide.flatMap(changesIn);
    if (did.length) news.current.push(`The user's next message takes the place of an earlier one, which already did this in the apps:\n${did.map((d) => `- ${d.what}${d.got ? ` → ${d.got}` : ""}`).join("\n")}\nIt is still done. Do not do it a second time. If the new message wants it otherwise, change what is there.`);
    const left = without(itemsNow.current, orders, entries);
    const changed = new Map(itemsNow.current.filter((it, i) => it !== left[i]).map((it) => [it.id, it]));
    setItems(() => left);
    if (hide.every((e) => e.error || e.note || (e.stopped && !e.text))) setGone((prev) => new Set([...prev, ...orders]));   // nothing worth keeping
    else { setSwap({ hide: [...orders], items: changed }); replacingNext.current = true; }
  }
  function retry(entry: Entry) {
    const parts = entry.order === newest?.order ? asked.current : null;
    void askIfPossible(entry.question, { kind: entry.direct, parts, file: entry.file }, () => putAway(entry));
  }
  /** Has the words above a changed visual written for the numbers it shows now. */
  function reword(item: Item) {
    void askIfPossible(langOf(homeOf(item)!.question) === "hi" ? "अब इन आँकड़ों में क्या खास है?" : "What stands out in these numbers now?", { parts: null, words: item.id });
  }

  function stop() {
    for (const ctrl of drawing.current.keys()) ctrl.abort();
    if (agent.busy || agent.phase === "speaking") agent.stopAnswer();
    desk.stop();
  }

  function remove(id: string) {
    for (const [ctrl, drawingId] of drawing.current) if (drawingId === id) ctrl.abort();
    if (picked?.item === id) setPicked(null);
    void leave(document.querySelector(`[data-stay="figure-${CSS.escape(id)}"]`)).then(() => { flushSync(() => patch(id, { removed: true })); keepFocus(`removed-${id}`); });
  }

  function byHand(id: string, kind: Change, names: string[] = []) {
    try { changeItem(id, kind, names); keepFocus(`figure-${id}`); }
    catch (e) { setNote((e as Error).message); }
  }
  function edited(item: Item, spec: AnySpec) {
    const had = numbersIn(copyText(item.spec as AnySpec));
    const typed = [...numbersIn(copyText(spec))].filter((n) => !had.has(n));
    patch(item.id, (it) => withVersion(it, { component: spec.component, spec, req: it.req, what: "Edited by you", marked: it.marked, typed: [...(it.typed ?? []), ...typed] }));
  }
  const toggle = useCallback((item: string, name: string, range = false) => {
    setPicked((was) => {
      const spec = itemsNow.current.find((it) => it.id === item)?.spec as AnySpec;
      if (range && was?.item === item) {
        const all = partsOf(spec).map((p) => p.name);
        const [a, b] = [all.indexOf(was.names.at(-1)!), all.indexOf(name)];
        if (a >= 0 && b >= 0) return { item, names: [...new Set([...was.names, ...all.slice(Math.min(a, b), Math.max(a, b) + 1)])] };
      }
      const names = was?.item !== item ? [name] : was.names.includes(name) ? was.names.filter((n) => n !== name) : [...was.names, name];
      return names.length ? { item, names } : null;
    });
    setPointed(true);
  }, []);
  useEffect(() => {
    if (!pointed) return;
    try { localStorage.setItem(mine(POINTED), "1"); wrong("kept"); } catch (e) { wrong("kept", `This browser isn't keeping anything: ${(e as Error).message}`); }
  }, [pointed, wrong]);

  /** Puts the agent's thread away and goes on with another chat, the same one afresh, or a new one (0). */
  function enter(to: number, into = channel) {
    if (working) stop();
    if (swap) { putBack(swap); setSwap(null); }
    rewording.current = null; replacingNext.current = false; about.current = null;
    setPast(entries.map((e) => unanswered(e.gone || e.pending ? { ...e, gone: undefined, pending: false, stopped: e.stopped || e.pending } : e)));
    setDirect([]); setExtras({});
    agent.clear(); desk.reset(); news.current = []; asking.current.clear();
    const first = entries.find((e) => e.talk === to);
    talkIn.current = first ? channelOf(first) : into;
    setChosen(talkIn.current);
    opened.current = talk.current = to;
    setView(null);
  }
  function openChat(to: number, order?: number) {
    if (!alive.some((e) => e.talk === to)) return;
    setPanel(null); setNote("");
    if (to !== open) setReplacing(null);
    if (to !== open) {
      if (to === talk.current) setView(null);
      else if (working) setView(to);
      else enter(to);
    }
    if (order !== undefined) requestAnimationFrame(() => scroll.holdAt(order));
  }
  const soon = useRef(0);
  /** The code of what a chat shows is fetched once the pointer rests on it, so that it is there by the click. */
  function soonOpen(to: number) {
    clearTimeout(soon.current);
    soon.current = window.setTimeout(() => void getReady(standing.flatMap((it) => (homeOf(it)!.talk === to && it.component ? [it.component] : []))), REST_MS);
  }
  function startNew(into = channel) {
    stop();
    enter(0, into);
    setNote(""); setPicked(null); setReplacing(null); setPanel(null);
  }
  function rename(t: number, name: string) {
    const first = alive.find((e) => e.talk === t)!;
    const to = name.trim();
    setExtras((prev) => ({ ...prev, [first.order]: { ...prev[first.order], name: to && to !== first.question ? to : undefined } }));
  }

  // The browser's Back and Forward go between chats, and back to the start page.
  const move = useRef({ openChat, startNew });
  move.current = { openChat, startNew };
  useEffect(() => {
    const here = window.history.state as { talk?: number; channel?: string } | null;
    if (here?.talk === undefined) window.history.replaceState({ talk: open, channel }, "");
    else if (here.talk !== open || (here.channel ?? "") !== channel) window.history.pushState({ talk: open, channel }, "");
  }, [open, channel]);
  useEffect(() => {
    const on = (e: PopStateEvent) => {
      const { talk: to, channel: into } = (e.state as { talk?: number; channel?: string } | null) ?? {};
      setPanel(null);
      if (to) move.current.openChat(to); else move.current.startNew(into);
    };
    window.addEventListener("popstate", on);
    return () => window.removeEventListener("popstate", on);
  }, []);

  const quietForClip = useRef(false);
  useEffect(() => onPlaying((playing) => {
    const a = agentNow.current!;
    if (playing && a.on && !a.muted) { quietForClip.current = true; a.setMuted(true); }
    if (!playing && quietForClip.current) { quietForClip.current = false; if (a.on && !a.paused) a.setMuted(false); }
  }), []);

  // The microphone never listens to a page nobody is looking at. An answer being spoken is allowed to finish.
  useEffect(() => {
    const hold = () => { const a = agentNow.current!; if (document.hidden && (a.phase === "listening" || a.phase === "hearing")) a.pause(true); };
    hold();
    document.addEventListener("visibilitychange", hold);
    return () => document.removeEventListener("visibilitychange", hold);
  }, [agent.phase]);

  function clearAll() {
    stop();
    const all = { past: entries.map((e) => ({ ...e, pending: false })), items: items.map((it) => still(swap?.items.get(it.id) ?? it)), handed };
    setItems(() => []); setDirect([]); setPast([]); setView(null); setSwap(null); setExtras({});
    agent.clear(); desk.reset(); setHanded([]); setChosen(talkIn.current); asking.current.clear();
    opened.current = talk.current = 0; seen.current = undefined; replacingNext.current = false; news.current = []; setReplacing(null);
    setUndo({ text: "All chats deleted.", at: Date.now(), run: () => { setPast(all.past); setHanded(all.handed); setItems((prev) => [...all.items, ...prev]); } });
  }
  function forget(t: number) {
    const orders = alive.filter((e) => e.talk === t).map((e) => e.order);
    if (t === talk.current) enter(0);
    else if (t === open) setView(null);
    setGone((prev) => new Set([...prev, ...orders]));
    const back = () => setGone((prev) => new Set([...prev].filter((o) => !orders.includes(o))));
    setUndo((was) => { const chats = (was?.chats ?? 0) + 1; return { text: chats > 1 ? `${chats} chats deleted.` : "Chat deleted.", at: Date.now(), chats, run: () => { was?.chats && was.run(); back(); } }; });
  }

  function edit(entry: Entry) {
    const text = draft.get();
    const was = { text, file, replacing };
    if ((text.trim() && text !== entry.question) || (file && file !== entry.file)) setUndo({ text: "What you had typed was put aside.", at: Date.now(), run: () => { draft.set(was.text); setFile(was.file); setReplacing(was.replacing); } });
    draft.set(entry.question); setFile(entry.file ?? null); setReplacing(entry.order);
    input.current?.focus();
  }

  async function take(files: FileList) {
    if (!files.length) return;
    try {
      setFile(await readFile(files[0]));
      setNote(files.length > 1 ? `One file at a time: this is ${files[0].name}. Copy the rest into it to use them together.` : "");
      input.current?.focus();
    } catch (e) { setNote((e as Error).message); }
  }

  function drop(e: DragEvent) {
    e.preventDefault();
    setDropping(false);
    void take(e.dataTransfer.files);
  }

  const latest = standing.filter((it) => homeOf(it)!.talk === open).sort((a, b) => homeOf(a)!.order - homeOf(b)!.order).at(-1);
  function step(by: number) {
    const it = pickedItem ?? latest;
    const to = (it?.at ?? 0) + by;
    if (!it?.versions?.[to] || it.changing !== undefined || editing.current === it.id) return;
    patch(it.id, (x) => showVersion(x, to)); setPicked(null);
  }
  // "/" goes to the text box, "?" lists the keys, Ctrl+Z steps the visual back. Esc stops, or drops what is picked.
  const keys = useRef({ stop, step, busy: false, picking: false, fresh: () => {}, side: () => {} });
  keys.current = { stop, step, busy: working || agent.phase === "speaking", picking: !!picked, fresh: () => newChat(), side: () => (narrow ? setPanel("chats") : showSide(!side)) };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.defaultPrevented || document.querySelector("dialog[open], [popover]:popover-open:not(.figure-big)")) return;
      const filled = !!document.querySelector(".figure-big");   // only its own keys work then
      const writing = /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable;
      if ((e.ctrlKey || e.metaKey) && !filled && e.shiftKey && e.key.toLowerCase() === "o") { e.preventDefault(); keys.current.fresh(); }
      if ((e.ctrlKey || e.metaKey) && !filled && !e.shiftKey && e.key.toLowerCase() === "b") { e.preventDefault(); keys.current.side(); }
      if (e.key === "/" && !writing && !filled) { e.preventDefault(); input.current?.focus(); }
      if (e.key === "?" && !writing && !filled) { e.preventDefault(); settings("shortcuts"); }
      if ((e.ctrlKey || e.metaKey) && !writing && /^[zy]$/i.test(e.key)) { e.preventDefault(); keys.current.step(e.shiftKey || e.key.toLowerCase() === "y" ? 1 : -1); }
      if (e.key === "Escape" && !filled) { if (keys.current.busy) keys.current.stop(); else if (keys.current.picking) setPicked(null); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const given = (of: number) => alive.filter((e) => e.talk === of).map((e) => `${e.question}\n${e.file?.text ?? ""}`).join("\n");
  const questions = given(open);
  const saidNumbers = useMemo(() => numbersIn(questions), [questions]);
  const finished = standing.filter((it) => !it.streaming && it.spec !== undefined && !it.failed);

  // Two visuals side by side: `left` stands in its reply, and the second one opens next to it.
  const left = beside ? finished.find((it) => it.id === beside.to) : undefined;
  function besideLeft(): Beside | undefined {
    if (!left) return undefined;
    if (beside!.with !== BEFORE) {
      const item = finished.find((it) => it.id === beside!.with);
      return item && { to: left.id, item, from: homeOf(item)!.talk === open ? "" : `From another chat: ${homeOf(item)!.question}` };
    }
    if (!left.versions || !left.at) return undefined;
    return { to: left.id, item: { ...showVersion(left, left.at - 1), id: `${left.id}-before`, versions: undefined, at: undefined, changing: undefined }, from: "This is the version before.", same: true };
  }
  const pair = besideLeft();
  const otherQuestions = pair && !pair.same ? given(homeOf(pair.item)!.talk) : "";
  const otherNumbers = useMemo(() => numbersIn(otherQuestions), [otherQuestions]);

  const toggles = useRef(new Map<string, (name: string, range?: boolean) => void>());
  const pickBar = picked && pickedSpec && <PickBar spec={pickedSpec} names={picked.names} marked={pickedItem!.marked} onChange={(c) => byHand(picked.item, c, picked.names)}
    onClear={() => { setPicked(null); keepFocus(`figure-${picked.item}`); }} />;
  /** What is picked in one of the two, where the other has it too. */
  function linkedIn({ spec }: Item): string[] {
    const has = new Set(spec ? namesIn(spec as AnySpec) : []);
    return picked!.names.filter((n) => has.has(n));
  }
  const act = useSettled<Doing>({
    edit, retry, reword, edited, remove, change: byHand, choose: (c) => void askIfPossible(c),
    goTo: (order, focus) => { travel(() => scroll.holdAt(order)); if (focus) document.getElementById(focus)?.focus({ preventScroll: true }); },
    putBack: (id) => { patch(id, { removed: false }); keepFocus(`figure-${id}`); },
    big: (id, on) => setBig(on ? id : ""),
    toggler: (id) => {
      if (!toggles.current.has(id)) toggles.current.set(id, (n, range) => toggle(id, n, range));
      return toggles.current.get(id)!;
    },
    editing: (id, on) => { editing.current = on ? id : null; if (on) setPicked(null); },
    step: (id, at) => { patch(id, (it) => showVersion(it, at)); setPicked(null); },
    redraw: (item) => { start(item.req, item.order, item).picked.catch(() => {}); },   // the visual itself says what went wrong
    compare: (id, withBefore) => (withBefore ? setBeside({ to: id, with: BEFORE }) : setChoosing(id)),
    stopCompare: () => setBeside(null),
    askAbout: () => { focusNext.current = true; },
    settings: (page) => settings(page ?? "keys"),
    confirm: async (yes, id) => {
      if (!id) return agent.answerConfirm(yes);
      const ask = desk.asks().find((a) => a.channel === id);
      if (!ask) return;   // pressed twice
      const here = talk.current;
      try {
        const { more, ...came } = await desk.answer(id, yes);
        if (talk.current !== here) return;
        const note = `The user pressed ${yes ? "Yes" : "No"} for the ${id} channel. It reported: ${JSON.stringify(came)}`;
        if (more && yes && !came.waiting) void agentNow.current!.agent.carryOn(`${note}\nThe user sees that. Now do what is left of their request, and do nothing twice.`);
        else agentNow.current!.agent.tell(note);
      } catch (e) {
        if (ask.order !== undefined) setExtras((prev) => ({ ...prev, [ask.order!]: { ...prev[ask.order!], note: `Your ${yes ? "yes" : "no"} couldn't be passed on: ${plain((e as Error).message)}` } }));
      }
    },
  });

  const inTurn = new Map<Entry, Item[]>(shown.map((e) => [e, []]));
  for (const it of items) for (const e of places.get(it.id)!.been) inTurn.get(e)?.push(it);
  function turnFor(e: Entry) {
    const mine = inTurn.get(e)!;
    const here = mine.filter((it) => !it.removed && homeOf(it) === e && it !== pair?.item);
    const away = mine.filter((it) => !it.removed && !here.includes(it));
    const pairHere = here.some((it) => it === left) ? pair : undefined;
    const pickHere = picked && (here.some((it) => it.id === picked.item) || pairHere?.item.id === picked.item) ? picked : undefined;
    const isLast = e === shown.at(-1);
    const asks: Ask[] = waits.asks.filter((a) => a.order === e.order);
    if (agent.confirm && agent.turns.some((t) => t.id === e.order) && e.did?.some((d) => d.step === agent.confirm!.stepId)) asks.push({ actions: actionsOf(agent.confirm, asking.current) });
    return (
      <ReplyNet key={e.order}><TurnView entry={e} act={act} visuals={here} moved={away} movedTo={away.map((it) => (it === pair?.item ? homeOf(left!) : homeOf(it))!.order)}
        removed={mine.filter((it) => it.removed && homeOf(it) === e)} old={here.length > 0 && outdated(here.at(-1)!, e, entries)}
        newest={isLast} working={isLast && working} fresh={!before.current.includes(e) && e.talk === talk.current}
        big={big || undefined} beside={pairHere} canCompare={finished.length > 1}
        picked={pickHere?.names} pickedIn={pickHere?.item} pickBar={pickHere && pickBar}
        linked={pairHere && pickHere ? linkedIn(pickHere.item === left!.id ? pairHere.item : left!) : undefined} said={saidNumbers} otherSaid={pairHere && otherNumbers}
        asks={asks.length ? asks : undefined} /></ReplyNet>
    );
  }

  const toast = undo && <Toast key={undo.at} text={undo.text} onUndo={undo.run} onDone={() => setUndo(null)} />;
  const pins = (latest?.spec as { markers?: unknown[] } | undefined)?.markers;
  const kind = pins?.length === 0 ? undefined : PART_NAME[latest?.component ?? ""] ?? partName(latest?.component ?? "");
  const lately = handed.filter((h) => h.channel === channel).slice(-SHOW_HANDED).reverse();
  const recent = shown.length ? [] : chatsOf(alive).filter((c) => channelOf(c.entries[0]) === channel).slice(0, RECENT_CHATS);
  const recentList = recent.length > 0 && <>
    <h2>Recent chats</h2>
    <ul aria-label="Recent chats" className="recent">{recent.map((c) => { const n = nameOf(c.entries[0]).replace(/\s+/g, " "); return (
      <li key={c.talk}><button type="button" lang={langOf(n)} onClick={() => openChat(c.talk)}><Icon name="chat" size={16} /><span>{n}</span><span className="quiet small">{dayOf(c.used)}</span></button></li>); })}</ul>
  </>;
  const coarse = matchMedia("(pointer: coarse)").matches;
  const here = connectors.find((c) => c.id === channel);
  const hint = !shown.length ? (here ? `Ask ${here.name}` : "Ask anything") : picked ? "Ask about it"
    : kind && !pointed ? `Reply, or ${coarse ? "tap" : "click"} ${/^[aeiou]/.test(kind) ? "an" : "a"} ${kind}` : "Reply";

  const dock = useRef<HTMLDivElement>(null);
  const fitDock = useCallback(() => document.querySelector<HTMLElement>(".thread")?.style.setProperty("--dock", `${dock.current!.offsetHeight}px`), []);   // only there, as all that inherits it is styled again
  useLayoutEffect(() => {
    const ro = new ResizeObserver(fitDock);
    ro.observe(dock.current!);
    return () => ro.disconnect();
  }, [fitDock]);

  // Whatever is still on the page after one of these changes travels to its new place.
  const placed = useRef<Places | null>(null);
  const when = [open, newest?.order, alive.length, side && !narrow, pair?.to, pair?.item.id, ...standing.flatMap((it) => (homeOf(it)!.talk === open ? `${it.id}@${homeOf(it)!.order}` : []))].join(" ");
  useLayoutEffect(() => {
    const was = placed.current;
    if (was) queueMicrotask(() => {   // once what this change set off has been drawn too
      if (placed.current !== was) return;
      placed.current = null;
      fitDock();
      scroll.settle();
      glide(was, flying.current === null ? null : document.getElementById(`turn-${flying.current}`)?.querySelector<HTMLElement>(".ask"));
      flying.current = null;
    });
  }, [when]);   // eslint-disable-line react-hooks/exhaustive-deps

  function showSide(on: boolean) {
    setSide(on);
    requestAnimationFrame(() => document.querySelector<HTMLElement>(on ? ".side .chats-head button" : ".bar button")?.focus({ preventScroll: true }));
    try { localStorage.setItem(mine(SIDE), on ? "on" : "off"); wrong("kept"); } catch (e) { wrong("kept", `This browser isn't keeping anything: ${(e as Error).message}`); }
  }
  const inDrawer = narrow && panel === "chats";
  const drawer = useDialog(inDrawer, () => setPanel(null), "left");
  const newChat = (into = channel) => { setLeaving(null); startNew(into); requestAnimationFrame(() => { window.scrollTo({ top: 0 }); input.current?.focus({ preventScroll: true }); }); };   // once the drawer is closed
  const pickChannel = (into: string) => { if (working) setLeaving(into); else newChat(into); };
  const channels = useMemo(() => [{ id: "", name: "Main" }, ...connectors], [connectors]);
  const leaveBar = leaving !== null && (
    <p className="toast toast-warn" role="alert">An answer is still running. Switch to {channels.find((c) => c.id === leaving)?.name ?? "that channel"} and stop it?{" "}
      <button type="button" className="btn btn-danger btn-sm" onClick={() => { const to = leaving; setLeaving(null); newChat(to); }}>Stop and switch</button>{" "}
      <button type="button" className="btn btn-sm" onClick={() => setLeaving(null)}>Stay</button></p>
  );
  const ofSide = useSettled({
    owner: homeOf, channelOf, onChannel: pickChannel, onNew: () => newChat(), onOpen: openChat, onSoon: soonOpen, onRename: rename, onDelete: forget, onSettings: () => settings(),
    onHide: () => (narrow ? setPanel(null) : showSide(false)),
  });
  const listed = useSame(alive, sameChats);
  const drawn = useSame(items, sameVisuals);
  const chats = (
    <Chats entries={listed} items={drawn} open={open} answering={working ? talk.current : 0} channels={channels} channel={channel}
      hideLabel={narrow ? "Close" : "Hide the sidebar"} {...ofSide}>{inDrawer && <>{leaveBar}{toast}</>}</Chats>
  );

  return (
    <ThemeContext value={theme}>
      <div className={`app${side && !narrow ? " app-side" : ""}${shown.length ? "" : " app-start"}${dropping ? " app-drop" : ""}`} onDrop={drop}
        onDragOver={(e) => { if (e.dataTransfer.types.includes("Files")) { e.preventDefault(); setDropping(true); } }}
        onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropping(false); }}>
        <a className="skip" href="#prompt">Skip to the text box</a>
        <Before when={when} run={() => { noteHeights(); placed.current ??= notice(newest?.question); }} />
        {!narrow && <aside className={side ? "side" : "side side-off"} inert={!side || !!big}>{chats}</aside>}
        {narrow && <dialog {...drawer} className="drawer" aria-label="Your chats" onClose={() => setPanel((p) => (p === "chats" ? null : p))}>{chats}</dialog>}
        <div className="page">
          {!shown.length && <div className="planet" aria-hidden="true" />}
          {(narrow || !side) && (
            <header data-stay="bar" className="bar" inert={!!big}>
              <IconButton icon="menu" size={20} label="Show your chats" onClick={() => (narrow ? setPanel("chats") : showSide(true))} />
              {name || here?.name ? <span className={name ? "bar-name" : "wordmark"} lang={langOf(name ?? here?.name ?? "")}>{name ?? here?.name}</span> : <Wordmark />}
              <IconButton icon="compose" size={20} label="New chat" className={shown.length ? undefined : "unused"} onClick={() => newChat()} />
            </header>
          )}
          <div className="banners" inert={!!big}>
            {!online ? <Notice tone="warn" compact title="You're offline">Your chats are all here. New answers need the internet.</Notice>
              : health === null && (
                <Notice compact title="Can't reach the server" actions={<button type="button" className="btn" disabled={looking} onClick={refreshHealth}>{looking ? "Checking…" : "Check again"}</button>}>
                  Answers need it. This looks again every few seconds.</Notice>
              )}
            {health?.mode === "demo" && <Notice tone="info" compact title="Samples only" actions={<button type="button" className="btn" onClick={() => settings("keys")}>Add your key</button>}>Answers are ready-made samples until an OpenRouter key is added.</Notice>}
            {Object.entries(problems).map(([about, why]) => why && <Notice key={about} compact onClose={() => setProblems((prev) => ({ ...prev, [about]: "" }))}>{why}</Notice>)}
          </div>

          <main>
            {shown.length
              ? <>
                  <h1 className="sr-only">{name}</h1>
                  {here && (
                    <p className="channel-bar" aria-label={`Channel: ${here.name}`}>
                      <Icon name="channel" size={14} /><span lang={langOf(here.name)}>{here.name}</span>
                      {!here.on && <> · Switched off <button type="button" className="link" onClick={() => turnOn(here)}>Turn it on</button></>}
                      {here.on && (here.problem || here.must_sign_in) && <> · <button type="button" className="link problem" onClick={() => settings("connectors")}>{here.must_sign_in && !here.has_key ? "Sign in" : "Needs attention"}</button></>}
                    </p>
                  )}
                  <div ref={scroll.list} className="thread">{shown.map(turnFor)}</div>
                  <div ref={scroll.end} className="thread-end" />
                </>
              : <div data-stay="hello" className="hello">
                  <h1 lang={here && langOf(here.name)}>{here ? here.name : <>What do you want to know<span>?</span></>}</h1>
                </div>}
          </main>

          <div ref={dock} className="dock" inert={!!big}>
            {scroll.more && shown.length > 0 && <button type="button" className="round to-end" aria-label="Go to the end" title="Go to the end" onClick={() => travel(() => scroll.holdAt("end"))}><Icon name="down" size={20} /></button>}
            {!inDrawer && leaveBar}
            {!inDrawer && toast}
            {view !== null && newest && <p className="toast" role="status">{working ? "Your other question is still being answered." : "Your other answer is ready."} <button type="button" className="link" onClick={() => openChat(talk.current)}>Show it</button></p>}
            {pickBar}
            {replacing !== null && <p className="toast" role="status">This replaces that message{shown.at(-1)?.order !== replacing && " and everything after it"}. <button type="button" className="link" onClick={() => { setReplacing(null); draft.set(""); setFile(null); input.current?.focus(); }}>Cancel</button></p>}
            <Composer agent={agent} draft={draft} onTyped={() => setNote("")} note={note} last={shown.at(-1)?.question} onSend={(t) => void send(t)} onStop={stop} onSettings={() => settings("keys")}
              working={working} input={input} start={!shown.length} hint={hint}
              file={file} onFiles={(f) => void take(f)} onPaste={(t) => setFile(attach("Pasted text", t))} onDropFile={() => setFile(null)} />
          </div>

          {!shown.length && here && (
            <div data-stay="examples" className="examples">
              {here.problem || !here.on
                ? <p className="small">{here.on ? here.problem : "This app is switched off."} {!here.on && <><button type="button" className="link" onClick={() => turnOn(here)}>Turn it on</button> or </>}
                  <button type="button" className="link" onClick={() => settings("connectors")}>Open Connectors</button></p>
                : <p className="quiet small">{canSay(here.tools.filter((t) => t.mode !== "off").map((t) => t.title))}</p>}
              {recentList}
              {lately.length > 0 && <>
                <h2>Done for Main</h2>
                <ul className="handed">{lately.map((h, i) => <li key={`${h.at}-${i}`}><span lang={langOf(h.task)}>{h.task}</span><span className="quiet" lang={langOf(h.result)}>{h.result}</span></li>)}</ul>
              </>}
            </div>
          )}
          {!shown.length && !here && (
            <div data-stay="examples" className="examples">
              <ul aria-label="Examples" className="chips">
                {EXAMPLES.map(({ text, kind }) => <li key={text}><button type="button" lang={langOf(text)} onClick={() => void askIfPossible(text, { kind })}><Kind of={kind} /><span>{text}</span></button></li>)}
              </ul>
              {recentList}
            </div>
          )}
        </div>
      </div>
      <CompareWith open={choosing !== null} onClose={() => setChoosing(null)} talk={open}
        choices={choosing === null ? NONE : finished.filter((it) => it.id !== choosing).map((item) => ({ item, entry: homeOf(item)! })).sort((a, b) => b.entry.order - a.entry.order)}
        onPick={(id) => { setBeside({ to: choosing!, with: id }); setChoosing(null); }} />
      <SettingsDialog open={panel === "settings"} page={page} onPage={setPage} onClose={() => setPanel(null)} onSaved={refreshHealth} themePref={pref} onThemePref={setPref}
        chats={panel === "settings" ? chatsOf(alive).length : 0} onClearChats={clearAll} apps={apps} onApps={setApps} memory={memory} onMemory={setMemory} />
    </ThemeContext>
  );
}
