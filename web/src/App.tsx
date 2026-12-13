import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import { probeServer, routes } from "voice-agent";
import { useVoiceAgent, type UseVoiceAgent } from "voice-agent/react";
import { AGENT_MAX_CHARS, SYSTEM_PROMPT, askUserTool, changeVisualTool, screenContext, showVisualTool, type DrawRequest, type OnScreen, type Picked } from "./agent.ts";
import { Answer, Waiting } from "./Answer.tsx";
import { attach, readFile, type Attached } from "./attach.ts";
import { numbersIn } from "./check-numbers.ts";
import { Composer } from "./Composer.tsx";
import { change, namesIn, partLabel, partsOf, type Change } from "./edit-spec.ts";
import { entriesFrom, foldsOf, isReply, langOf, ownerOf, showVersion, stageFor, touch, withVersion, wordsFor, type Entry, type Item } from "./entries.ts";
import { fetchHealth, type Health } from "./health.ts";
import { History, whenOf } from "./History.tsx";
import { keepFocus } from "./keep-focus.ts";
import { PickBar } from "./PickBar.tsx";
import { loadTalks, saveTalks, type Saved, type Store } from "./saved.ts";
import { SettingsDialog } from "./SettingsDialog.tsx";
import { Shortcuts } from "./Shortcuts.tsx";
import { copyText, type AnySpec } from "./spec-text.ts";
import { MAX_TEXT, visualizeText, type KindHint, type Meta } from "./text-client.ts";
import { Toast } from "./Toast.tsx";
import { ThemeContext, useThemePref } from "./theme.ts";
import { validateSpec } from "./validate.ts";

const EXAMPLES: { text: string; kind: KindHint }[] = [
  { text: "Compare three phone plans: Basic ₹299 with 2 GB a day, Plus ₹449 with 3 GB, Max ₹699 with no limit", kind: "table" },
  { text: "Show monthly signups: Jul 120, Aug 180, Sep 240, Oct 310, Nov 390", kind: "bar_chart" },
  { text: "लोन की EMI निकालने का कैलकुलेटर बनाओ", kind: "widget" },
];
const RECENT_TALKS = 3;
const EARLIER_TOLD = 5;
const SHORT_QUESTION = 200;
const DRAFT = "iui-draft";
const DRAFT_FILE = "iui-draft-file";
const PLACE = "iui-place";
const BEFORE = "before";   // compares a visual with its own earlier version
const POINTED = "iui-pointed";
const PART_NAME: Record<string, string> = { bar_chart: "bar", line_chart: "point", table: "row", diagram: "box", map: "pin" };
/** Marks this page's entries in the browser's Back history, since a reload numbers the answers afresh. */
const RUN = crypto.randomUUID();

interface Start extends Saved { store: Store; draft: string; file: Attached | null; pointed: boolean; problem: string; at: Entry | undefined }
function readSaved(): Start {
  try {
    const { entries, items, damaged, ...store } = loadTalks();
    const place = JSON.parse(sessionStorage.getItem(PLACE) ?? "null") as { talk: number; nth: number } | null;   // the answer this tab had open
    return {
      entries, items, store, draft: sessionStorage.getItem(DRAFT) ?? "", file: JSON.parse(sessionStorage.getItem(DRAFT_FILE) ?? "null"), pointed: !!localStorage.getItem(POINTED),
      at: place ? entries.filter((e) => e.talk === place.talk)[place.nth] : undefined,
      problem: damaged ? `${damaged === 1 ? "One earlier conversation" : `${damaged} earlier conversations`} couldn't be read. The others are here.` : "",
    };
  } catch (e) {
    return { entries: [], items: [], store: { seen: new Map(), written: new Map() }, draft: "", file: null, pointed: false, at: undefined, problem: `Earlier answers couldn't be read (${(e as Error).message}).` };
  }
}

/** A server error without its code and full stop, to go inside a sentence. */
const plain = (why: string) => why.replace(/^Error code: \d+ - /, "").replace(/\.+$/, "");

interface PickedParts { item: string; names: string[] }
type Extra = Pick<Entry, "about" | "choices" | "topic" | "answered" | "note" | "file">;
interface Asking { kind?: KindHint; replaceLast?: boolean; parts?: PickedParts | null; file?: Attached; reply?: boolean }

export function App() {
  const [pref, setPref, theme] = useThemePref();
  const [health, setHealth] = useState<Health | null | undefined>(undefined);
  const [online, setOnline] = useState(navigator.onLine);
  const [saved] = useState(readSaved);
  const [text, setText] = useState(saved.draft);
  const [file, setFile] = useState(saved.file);            // goes along with the next question
  const [replacing, setReplacing] = useState<number | null>(null);   // the answer whose question is being edited
  const [items, showItems] = useState<Item[]>(saved.items); // oldest first
  const [direct, setDirect] = useState<Entry[]>([]);       // answered by a visual alone, without the agent
  const [past, setPast] = useState<Entry[]>(saved.entries); // earlier conversations
  const [extras, setExtras] = useState<Record<number, Extra>>({});
  const [gone, setGone] = useState<ReadonlySet<number>>(new Set());   // answers deleted from History
  const [view, setView] = useState<number | null>(saved.at?.order ?? null);   // an earlier answer the user went to
  const [stay, setStay] = useState(false);                 // they went there while a new answer was on its way
  const [picked, setPicked] = useState<PickedParts | null>(null);
  const [pointed, setPointed] = useState(saved.pointed);
  const [beside, setBeside] = useState<string | null>(null);   // a second visual, to compare with, or BEFORE
  const [undo, setUndo] = useState<{ text: string; run: () => void } | null>(null);
  const [note, setNote] = useState("");
  const [big, setBig] = useState(false);                   // a visual fills the screen
  const input = useRef<HTMLTextAreaElement>(null);
  const focusNext = useRef(false);                         // leaving it goes to the text box
  useEffect(() => { if (!big && focusNext.current) { focusNext.current = false; input.current?.focus(); } }, [big]);
  const [dropping, setDropping] = useState(false);
  const [saveProblem, setSaveProblem] = useState(saved.problem);
  const [panel, setPanel] = useState<"history" | "compare" | "settings" | "keys" | null>(null);
  const drawing = useRef(new Map<AbortController, string>());   // visuals being written, with their id once picked
  const agentNow = useRef<UseVoiceAgent>(null);
  const itemsNow = useRef(items);
  const onScreen = useRef<(OnScreen & { talk?: number })[]>([]);
  const looked = useRef<{ entry: Entry; text: string; ids: Set<string> } | null>(null);   // the finished answer on the page
  const about = useRef<{ looked: typeof looked.current; picked: PickedParts | null; file?: Attached; reply?: boolean } | null>(null);   // the same, from the moment a question was typed
  const lastPicked = useRef<PickedParts | null>(null);
  const asked = useRef<PickedParts | null>(null);          // what the last typed question was about, for Try again
  const prior = useRef<number>(undefined);                 // the newest finished answer
  const before = useRef<Entry[]>([]);                      // this conversation's questions from before it was opened again
  const opened = useRef(saved.at?.talk ?? 0);              // an earlier conversation the user went back to
  const talk = useRef(opened.current);
  const editing = useRef<string | null>(null);             // the visual whose data is being edited by hand
  const entriesNow = useRef<Entry[]>([]);
  const rewording = useRef<string | null>(null);           // the visual the next question is to describe again
  const swap = useRef<{ old: number; by?: number } | null>(null);   // an answer the next one takes the place of

  const refreshHealth = useCallback(() => { void fetchHealth().then(setHealth); }, []);
  useEffect(refreshHealth, [refreshHealth]);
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
    const all = entriesNow.current;
    const own = all.find((e) => e.order >= order);
    return all.filter((e) => e.talk === (own?.talk ?? talk.current) && e.order <= (own?.order ?? Infinity) && e.file).at(-1)?.file;
  }
  /** Everything the visual writer gets besides the request itself. */
  function dataFor(req: DrawRequest, order: number, now = ""): string {
    const f = req.withFile ? fileAt(order) : undefined;
    return [now, req.data, f && `The file "${f.name}":\n${f.text}`].filter(Boolean).join("\n\n").slice(0, MAX_TEXT);
  }

  /** Streams one visual in, or draws one `again` in its old place. `picked` settles once its type is known; `failure` once it has ended. */
  function start(req: DrawRequest, order: number, again?: Item) {
    const ctrl = new AbortController();
    drawing.current.set(ctrl, again?.id ?? "");
    if (again) patch(again.id, { streaming: true, spec: undefined, stale: false, failed: undefined });
    let settle!: { resolve: (p: Picked | null) => void; reject: (e: Error) => void };
    const type = new Promise<Picked | null>((resolve, reject) => { settle = { resolve, reject }; });
    const failure = (async () => {
      let id = again?.id ?? "";
      let begun = false;
      const why = await write({ ...req, data: dataFor(req, order) }, ctrl, (component, visual_id) => {
        begun = true;
        if (again) patch(id, { component });
        else {
          id = visual_id;
          drawing.current.set(ctrl, id);
          setItems((prev) => [...prev, { id, order, req, component, spec: undefined, streaming: true, stale: false }]);
        }
        settle.resolve({ id, component });
      }, (spec, stale) => patch(id, { spec, stale }), () => settle.resolve(null), !!again);
      if (id) patch(id, { streaming: false, ...(why && { failed: why }), ...(again && !begun && { component: again.component, spec: again.spec, stale: again.stale }) });
      settle.reject(new Error(why));   // does nothing when a type was picked
      return why;
    })();
    return { picked: type, failure };
  }

  /** Runs one request to the visual writer. Resolves with what went wrong, or "". */
  async function write(req: DrawRequest, ctrl: AbortController, onType: (component: string, id: string) => void,
    onSpec: (spec: unknown, stale: boolean) => void, onNone: () => void, noneIsWrong: boolean): Promise<string> {
    let ended = false;
    let why = "";
    try {
      await visualizeText(req.text, req.kind, (m: Meta) => {
        if (m.type === "picked") onType(m.component, m.visual_id);
        if (m.type === "none") { onNone(); if (noneIsWrong) why = "no visual fits this"; }
        if (m.type === "error") why = m.message;
        if (m.type === "done" || m.type === "none" || m.type === "error") ended = true;
      }, (store) => store.subscribe((_, v) => { if (v) onSpec(v.spec, v.stale); }), fetch, ctrl.signal, req.data);
      if (!ended) why = "the connection closed early";
    } catch (e) {
      why = ctrl.signal.aborted ? "Stopped" : `the connection failed (${(e as Error).message})`;
    }
    drawing.current.delete(ctrl);
    return why;
  }

  /** Draws a new version of a visual. The one on the page stays until the new one is whole. */
  function redrawAs(req: DrawRequest, order: number, id: string) {
    const item = itemsNow.current.find((it) => it.id === id && !it.removed);
    if (!item) throw new Error(`There is no visual ${id}. The ids are in page_context.`);
    if (item.streaming || item.changing !== undefined) throw new Error("That visual is still being drawn. Tell the user to wait for it.");
    if (editing.current === id) throw new Error("The user is editing its data right now. Tell them to save or cancel that first.");
    const ctrl = new AbortController();
    drawing.current.set(ctrl, id);
    patch(id, { changing: order });
    const now = `The current version. Change only what was asked and copy the rest exactly:\n${JSON.stringify(item.spec)}`;
    const full = { ...req, data: dataFor(req, order, now.length < MAX_TEXT ? now : "") };
    let settle!: { resolve: (p: Picked | null) => void; reject: (e: Error) => void };
    const type = new Promise<Picked | null>((resolve, reject) => { settle = { resolve, reject }; });
    void (async () => {
      let made: { component?: string; spec: unknown; stale: boolean } = { spec: undefined, stale: false };
      let why = await write(full, ctrl, (component) => { made = { ...made, component }; settle.resolve({ id, component }); },
        (spec, stale) => { made = { ...made, spec, stale }; }, () => settle.resolve(null), true);
      if (!why && (made.stale || (made.component !== "widget" && !validateSpec(made.spec).ok))) why = "part of it didn't arrive";
      patch(id, (it) => (why ? { ...it, changing: undefined } : withVersion({ ...it, changing: undefined }, { ...made, req, what: "Redrawn", by: order })));
      if (why) {
        const note = why === "Stopped" ? "The change was stopped. The visual is as it was." : `That change didn't work: ${plain(why)}. The visual is as it was.`;
        setExtras((prev) => ({ ...prev, [order]: { ...prev[order], note } }));
      }
      settle.reject(new Error(why));
    })();
    return type;
  }

  /** Changes a visual without drawing it again. `by` is the question that asked for it, when one did. */
  function changeItem(id: string, kind: Change | "undo", names: string[], title = "", by?: number) {
    const item = itemsNow.current.find((it) => it.id === id && !it.removed);
    if (!item) throw new Error(`There is no visual ${id}. The ids are in page_context.`);
    if (item.streaming || item.changing !== undefined) throw new Error("That visual is still being drawn. Tell the user to wait for it.");
    if (editing.current === id) throw new Error("The user is editing its data right now. Tell them to save or cancel that first.");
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
      component: spec.component, spec, req: it.req, stale: false, typed: it.typed, what, by, marked: marked ?? it.marked?.filter((n) => left.has(n)),
    }));
    setPicked(null);
    return { what, spec };
  }

  const askedNow = () => Math.max(...agentNow.current!.agent.state().turns.filter((t) => t.role === "user").map((t) => t.id));
  const agent = useVoiceAgent({
    system: SYSTEM_PROMPT,
    context: () => {
      const was = about.current?.looked ?? looked.current;
      const parts = about.current ? about.current.picked : lastPicked.current;
      const shown = onScreen.current.filter((it) => was?.ids.has(it.id) || it.talk === talk.current);
      return screenContext(
        shown.map((it) => ({ ...it, viewing: !!was?.ids.has(it.id), ...(parts?.item === it.id && { picked: parts.names }) })),
        was && was.entry.order !== prior.current ? { question: was.entry.question, text: was.text } : undefined,
        before.current.slice(-EARLIER_TOLD), fileAt(Infinity));
    },
    tools: [
      showVisualTool((req, replaces) => (replaces ? redrawAs(req, askedNow(), replaces) : start(req, askedNow()).picked)),
      changeVisualTool((id, kind, names, title) => changeItem(id, kind, names, title, askedNow())),
      askUserTool((choices) => { const order = askedNow(); setExtras((prev) => ({ ...prev, [order]: { ...prev[order], choices } })); }, () => agentNow.current!.on),
    ],
  });
  agentNow.current = agent;

  if (!agent.turns.length && !direct.length) talk.current = opened.current;
  else talk.current ||= Date.now();
  const current = [...entriesFrom(agent.turns, talk.current), ...direct.map((e) => ({ ...e, talk: talk.current }))].sort((a, b) => a.order - b.order);
  const entries: Entry[] = [...past, ...current].map((e) => ({ ...e, ...extras[e.order], gone: e.gone || gone.has(e.order) }));
  entriesNow.current = entries;
  const folds = foldsOf(items, entries);
  const rootOf = (e: Entry) => folds.get(e) ?? e;
  const alive = entries.filter((e) => !e.gone && !rootOf(e).gone);
  const listed = alive.filter((e) => rootOf(e) === e && !e.answered);
  const now = talk.current ? alive.filter((e) => e.talk === talk.current) : [];
  const newest = now.at(-1);
  // A follow-up leaves the page as it is until there is something to show for it.
  const begun = (e: Entry) => !e.pending || !!e.text || !!e.error || !!e.direct || rootOf(e) !== e || items.some((it) => ownerOf(it, entries) === e);
  const waiting = newest && looked.current && !begun(newest) ? newest : undefined;
  const latest = waiting ? undefined : newest && rootOf(newest);
  const stage = stageFor(entries, items, alive.find((e) => e.order === view)?.order ?? (waiting ? looked.current!.entry.order : latest?.order) ?? NaN);
  const { said, old } = stage && !stage.carried ? wordsFor(stage.entry, stage.visuals, entries) : { said: stage?.entry, old: false };
  const atNewest = !!stage && !waiting && stage.entry === latest;
  const working = agent.busy || direct.some((e) => e.pending) || items.some((it) => it.streaming || it.changing !== undefined);

  const finished = now.filter((e) => !e.pending).at(-1);
  prior.current = finished && rootOf(finished).order;
  before.current = now.filter((e) => past.some((p) => p.order === e.order));
  if (!stage) looked.current = null;
  else if (!said!.pending) looked.current = { entry: stage.entry, text: said!.text, ids: new Set(stage.visuals.map((it) => it.id)) };
  const main = stage?.visuals.at(-1);
  const earlier = beside === BEFORE && main?.versions && main.at ? { ...showVersion(main, main.at - 1), id: `${main.id}-before`, versions: undefined, at: undefined, changing: undefined } : undefined;
  const besideItem = earlier ?? (stage && items.find((it) => it.id === beside && !it.removed && !stage.visuals.includes(it) && !ownerOf(it, entries)?.gone));
  const besideEntry = besideItem && ownerOf(besideItem, entries);
  if (besideItem && !earlier) looked.current?.ids.add(besideItem.id);
  onScreen.current = items.map((it) => ({ ...it, prompt: it.req.text, owner: ownerOf(it, entries) }))
    .filter((it) => !it.removed && !it.owner?.gone).map((it) => ({ ...it, talk: it.owner?.talk })).reverse();
  lastPicked.current = picked;
  const pickedItem = picked && items.find((it) => it.id === picked.item && !it.removed && !it.streaming);
  const pickedSpec = pickedItem && (pickedItem.spec as AnySpec | undefined);

  // A new question, typed or spoken: what was picked is now part of it.
  const seen = useRef(newest?.order);
  useEffect(() => {
    if (!newest || newest.order <= (seen.current ?? -Infinity)) return;
    seen.current = newest.order;
    if (before.current.includes(newest)) return;   // an earlier conversation was opened; nothing was asked
    setStay(false);
    const parts = about.current ? about.current.picked : picked;
    const item = parts && itemsNow.current.find((it) => it.id === parts.item);
    const back = now.at(-2);   // the agent may have asked something back
    const answers = !!back?.choices && (about.current?.reply || isReply(newest.question, back.choices));
    const sent = about.current?.file;
    if (rewording.current) patch(rewording.current, (it) => touch({ ...it, versions: it.versions?.map((v, i) => (i === it.at ? { ...v, words: newest.order } : v)) }, newest.order));
    rewording.current = null;
    if (swap.current) swap.current.by = newest.order;
    setExtras((prev) => ({
      ...prev,
      ...(answers && { [back!.order]: { ...prev[back!.order], answered: true } }),
      [newest.order]: {
        ...prev[newest.order], ...(answers && { topic: back!.topic ?? back!.question }),
        ...(item && !newest.direct && { about: partLabel(item.spec as AnySpec, parts.names) }), ...(sent && { file: sent }),
      },
    }));
    setPicked(null);
    about.current = null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [newest?.order]);
  // An edited question takes the place of the old one, once it has a good answer of its own.
  useEffect(() => {
    const s = swap.current;
    if (!s?.by || !newest || newest.order !== s.by || newest.pending) return;
    swap.current = null;
    if (newest.error || newest.stopped || rootOf(newest).order === s.old) return;
    hide([s.old], "The earlier answer was replaced.");
  }, [newest?.order, newest?.pending]);   // eslint-disable-line react-hooks/exhaustive-deps
  // Once it has begun, the page turns to it, unless the user went to read something else meanwhile.
  useEffect(() => { if (newest && !before.current.includes(newest) && !waiting && !stay) setView(null); }, [newest?.order, !waiting]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { window.scrollTo({ top: 0 }); }, [stage?.entry.order]);
  useEffect(() => { setBeside(null); setPicked(null); }, [stage?.visuals.at(-1)?.id]);

  const title = stage ? `${working && atNewest ? "… " : ""}${(stage.entry.topic ?? stage.entry.question).replace(/\s+/g, " ").slice(0, 70)} | Intelligent UI` : "Intelligent UI";
  useEffect(() => { document.title = title; }, [title]);

  // History is written when nothing is moving, one conversation at a time.
  function save(closing = false) {
    const still = (it: Item): Item => (it.streaming ? { ...it, streaming: false, failed: "Stopped" } : it.changing !== undefined ? { ...it, changing: undefined } : it);
    try {
      const moved = saveTalks({
        entries: closing ? alive.map((e) => (e.pending ? { ...e, pending: false, stopped: true } : e)) : alive, items: closing ? items.map(still) : items,
      }, (it) => { const e = ownerOf(it, entries); return e?.gone ? undefined : e; }, saved.store);
      if (stage) sessionStorage.setItem(PLACE, JSON.stringify({ talk: moved.get(stage.entry.talk) ?? stage.entry.talk, nth: alive.filter((e) => e.talk === stage.entry.talk).indexOf(stage.entry) }));
      else sessionStorage.removeItem(PLACE);
      if (moved.size) {
        setPast((prev) => prev.map((e) => ({ ...e, talk: moved.get(e.talk) ?? e.talk })));
        opened.current = moved.get(opened.current) ?? opened.current;
        talk.current = moved.get(talk.current) ?? talk.current;
        setNote("This conversation went on in another tab too. Both are kept in History.");
      }
      setSaveProblem(saved.problem);
    } catch (e) {
      setSaveProblem((e as Error).name === "QuotaExceededError" ? "This browser has no room left, so new answers aren't being kept. Delete some old ones below."
        : `New answers aren't being kept: ${(e as Error).message}`);
    }
  }
  useEffect(() => { if (!working) save(); }, [working, agent.turns, direct, past, items, gone, extras, stage?.entry.order]);   // eslint-disable-line react-hooks/exhaustive-deps
  const saveNow = useRef(save);
  saveNow.current = save;
  useEffect(() => {
    const on = () => saveNow.current(true);
    window.addEventListener("pagehide", on);
    return () => window.removeEventListener("pagehide", on);
  }, []);
  useEffect(() => {
    try {
      if (text) sessionStorage.setItem(DRAFT, text); else sessionStorage.removeItem(DRAFT);
      if (file) sessionStorage.setItem(DRAFT_FILE, JSON.stringify(file)); else sessionStorage.removeItem(DRAFT_FILE);
    } catch (e) { setSaveProblem(`Your unsent question isn't being kept: ${(e as Error).message}`); }
  }, [text, file]);

  /** Text to visual with no agent in between: demo mode, and when only the visual writer has a key. */
  async function drawDirectly(question: string, kind: KindHint, demo: boolean) {
    const order = Math.max(0, ...entries.map((e) => e.order), ...agent.turns.map((t) => t.id)) + 0.001;
    const entry: Entry = { order, question, spoken: false, text: "", status: "Choosing a visual", pending: true, stopped: false, direct: kind, talk: 0 };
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

  async function ask(raw: string, { kind = "auto", replaceLast = false, parts = picked, file, reply }: Asking = {}) {
    let question = raw.trim();
    if (!question) return;
    if (question.length > AGENT_MAX_CHARS) {   // the kit would cut it, so the whole text goes along as a file
      file = attach("Your text", file ? `${question}\n\n${file.text}` : question);
      question = question.split("\n")[0].slice(0, SHORT_QUESTION);
    }
    if (stage && stage.entry.talk !== talk.current) enter(stage.entry.talk);
    about.current = { looked: looked.current, picked: parts, file, reply };
    asked.current = parts;
    setNote(""); setStay(false); setUndo(null);
    if (matchMedia("(pointer: coarse)").matches) input.current?.blur();   // puts the phone's keyboard away
    await probeServer();
    const noAgent = routes().chat === "none";
    if (noAgent) return drawDirectly(question, kind, health?.mode === "demo");
    await agent.ask(question, { replaceLast });
  }
  /** Sends what is in the text box. It stays there when it can't go. */
  async function send(typed: string) {
    if (!typed.trim() && !file) return;
    if (!navigator.onLine) return setNote("You're offline, so this wasn't sent. It stays here until you are back.");
    if (health === null) {
      const now = await fetchHealth();
      setHealth(now);
      if (!now) return setNote("The server isn't running, so this wasn't sent. It stays here.");
    }
    setText(""); setFile(null); setReplacing(null);
    swap.current = replacing === null ? null : { old: replacing };
    await ask(typed.trim() || (/\.\w+$/.test(file!.name) ? `What stands out in ${file!.name}?` : "What stands out in this text?"), { file: file ?? undefined });
  }
  function retry(entry: Entry) {
    const old = past.some((e) => e.order === entry.order);   // from before this page was opened, so the agent has no turn to replace
    if (old) setGone((prev) => new Set([...prev, entry.order]));
    else setItems((prev) => prev.filter((it) => ownerOf(it, entries) !== entry));
    if (entry.direct) setDirect((prev) => prev.filter((e) => e.order !== entry.order));
    void ask(entry.question, { kind: entry.direct, replaceLast: !entry.direct && !old, parts: old ? null : asked.current, file: entry.file });
  }
  /** Has the sentence above a changed visual written for the numbers it shows now. */
  function reword(item: Item) {
    rewording.current = item.id;
    void ask(langOf(stage!.entry.question) === "hi" ? "अब इन आँकड़ों में क्या खास है?" : "What stands out in these numbers now?", { parts: null });
  }

  function stop() {
    for (const ctrl of drawing.current.keys()) ctrl.abort();
    if (agent.busy || agent.phase === "speaking") agent.stopAnswer();
  }

  function remove(id: string) {
    for (const [ctrl, drawingId] of drawing.current) if (drawingId === id) ctrl.abort();
    patch(id, { removed: true });
    keepFocus(`removed-${id}`);
  }

  function byHand(id: string, kind: Change, names: string[] = []) {
    try { changeItem(id, kind, names); keepFocus(`figure-${id}`); }
    catch (e) { setNote((e as Error).message); }
  }
  function edited(item: Item, spec: AnySpec) {
    const had = numbersIn(copyText(item.spec as AnySpec));
    const typed = [...numbersIn(copyText(spec))].filter((n) => !had.has(n));
    patch(item.id, (it) => withVersion(it, { component: spec.component, spec, req: it.req, stale: false, what: "Edited by you", marked: it.marked, typed: [...(it.typed ?? []), ...typed] }));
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
    try { localStorage.setItem(POINTED, "1"); } catch (e) { setSaveProblem(`This browser isn't keeping anything: ${(e as Error).message}`); }
  }, [pointed]);

  function redraw(item: Item) {
    start(item.req, item.order, item).picked.catch(() => {});   // the visual itself says what went wrong
  }

  /** Puts the current conversation away and goes on with another, or with a new one (0). */
  function enter(to: number) {
    if (working) stop();
    setPast(entries.map((e) => ({ ...e, pending: false })));
    setDirect([]);
    agent.clear();
    opened.current = talk.current = to;
  }
  function goTo(order: number) {
    const entry = entries.find((e) => e.order === order);
    if (!entry || entry.gone) return;
    if (working) setStay(true);
    else if (entry.talk !== talk.current) enter(entry.talk);
    setView(order); setUndo(null);
  }
  function startNew() {
    stop();
    enter(0);
    setView(null); setUndo(null); setNote(""); setPicked(null); setReplacing(null);
  }

  // The browser's Back and Forward go through the answers, and back to the start page.
  const place = stage?.entry.order ?? null;
  const move = useRef({ goTo, startNew });
  move.current = { goTo, startNew };
  useEffect(() => {
    const here = window.history.state as { run?: string; order?: number | null } | null;
    if (here?.run !== RUN) window.history.replaceState({ run: RUN, order: place }, "");
    else if (here.order !== place) window.history.pushState({ run: RUN, order: place }, "");
  }, [place]);
  useEffect(() => {
    const on = (e: PopStateEvent) => {
      const to = e.state as { run?: string; order?: number | null } | null;
      setPanel(null);
      if (to?.run === RUN && to.order != null) move.current.goTo(to.order);
      else move.current.startNew();
    };
    window.addEventListener("popstate", on);
    return () => window.removeEventListener("popstate", on);
  }, []);

  // The microphone never listens to a page nobody is looking at. An answer being spoken is allowed to finish.
  useEffect(() => {
    const hold = () => { const a = agentNow.current!; if (document.hidden && (a.phase === "listening" || a.phase === "hearing")) a.pause(true); };
    hold();
    document.addEventListener("visibilitychange", hold);
    return () => document.removeEventListener("visibilitychange", hold);
  }, [agent.phase]);

  function clearAll() {
    stop();
    const all = { past: entries.map((e) => ({ ...e, pending: false })), items };
    setItems(() => []); setDirect([]); setPast([]); setView(null); setPanel(null);
    agent.clear();
    opened.current = talk.current = 0;
    setUndo({ text: "History cleared.", run: () => { setPast(all.past); setItems((prev) => [...all.items, ...prev]); } });
  }

  /** Takes answers away, with the questions that only led up to them. */
  function hide(orders: number[], text: string) {
    const all = new Set(orders);
    for (const order of orders) {
      const at = entries.findIndex((e) => e.order === order);
      for (let i = at - 1; i >= 0 && entries[i].answered && entries[i].talk === entries[at].talk; i--) all.add(entries[i].order);
    }
    setGone((prev) => new Set([...prev, ...all]));
    if (view !== null && all.has(view)) setView(null);
    setUndo({ text, run: () => setGone((prev) => new Set([...prev].filter((o) => !all.has(o)))) });
  }
  const forget = (order: number) => hide([order], "Answer deleted.");
  const forgetTalk = (t: number) => hide(listed.filter((e) => e.talk === t).map((e) => e.order), "Conversation deleted.");

  function edit(entry: Entry) {
    const was = { text, file };
    if (text.trim() && text !== entry.question) setUndo({ text: "What you had typed was put aside.", run: () => { setText(was.text); setFile(was.file); setReplacing(null); } });
    setText(entry.question); setFile(entry.file ?? null); setReplacing(entry.order);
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

  function step(by: number) {
    const to = (main?.at ?? 0) + by;
    if (!main?.versions?.[to] || main.changing !== undefined || editing.current === main.id) return;
    patch(main.id, (it) => showVersion(it, to)); setPicked(null);
  }
  // "/" goes to the text box, "?" lists the keys, Ctrl+Z steps the visual back. Esc stops, or drops what is picked.
  const keys = useRef({ stop, step, busy: false, picking: false });
  keys.current = { stop, step, busy: working || agent.phase === "speaking", picking: !!picked };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.defaultPrevented || document.querySelector("dialog[open], [popover]:popover-open")) return;
      const writing = /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable;
      if (e.key === "/" && !writing) { e.preventDefault(); input.current?.focus(); }
      if (e.key === "?" && !writing) { e.preventDefault(); setPanel("keys"); }
      if ((e.ctrlKey || e.metaKey) && !writing && /^[zy]$/i.test(e.key)) { e.preventDefault(); keys.current.step(e.shiftKey || e.key.toLowerCase() === "y" ? 1 : -1); }
      if (e.key === "Escape") { if (keys.current.busy) keys.current.stop(); else if (keys.current.picking) setPicked(null); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const given = (of: number) => entries.filter((e) => e.talk === of).map((e) => `${e.question}\n${e.file?.text ?? ""}`).join("\n");
  const questions = stage ? given(stage.entry.talk) : "";
  const saidNumbers = useMemo(() => numbersIn(questions), [questions]);
  const otherQuestions = besideEntry ? given(besideEntry.talk) : "";
  const otherNumbers = useMemo(() => numbersIn(otherQuestions), [otherQuestions]);
  const toggles = useRef(new Map<string, (name: string, range?: boolean) => void>());
  const togglerFor = (id: string) => {
    if (!toggles.current.has(id)) toggles.current.set(id, (name, range) => toggle(id, name, range));
    return toggles.current.get(id)!;
  };
  const comparable = (it: Item) => !it.removed && !it.streaming && it.spec !== undefined && !it.failed;
  const others = listed.filter((e) => e !== stage?.entry && items.some((it) => comparable(it) && ownerOf(it, entries) === e && !stage?.visuals.includes(it)));
  const pickBar = picked && pickedSpec && <PickBar spec={pickedSpec} names={picked.names} marked={pickedItem!.marked} onChange={(c) => byHand(picked.item, c, picked.names)}
    onClear={() => { setPicked(null); keepFocus(`figure-${picked.item}`); }} />;
  const linkedTo = (item: Item) => {
    if (!picked || !besideItem || picked.item === item.id) return undefined;
    const has = new Set(item.spec ? namesIn(item.spec as AnySpec) : []);
    return picked.names.filter((n) => has.has(n));
  };
  const actions = (item: Item) => (item === earlier ? { said: saidNumbers, linked: linkedTo(item), onRemove: () => {}, onRedraw: () => {}, onStopCompare: () => setBeside(null) } : {
    picked: picked?.item === item.id ? picked.names : undefined, linked: linkedTo(item), pickBar,
    said: item.id === beside ? otherNumbers : saidNumbers,
    onPick: togglerFor(item.id),
    onEditing: (on: boolean) => { editing.current = on ? item.id : null; if (on) setPicked(null); },
    onChange: (c: Change) => byHand(item.id, c),
    onCompareBefore: item === main && item.at ? () => setBeside(BEFORE) : undefined,
    onRemove: () => remove(item.id), onRedraw: () => redraw(item),
    onStep: (to: number) => { patch(item.id, (it) => showVersion(it, to)); setPicked(null); },
    onEdited: (spec: AnySpec) => edited(item, spec),
    onCompare: others.length && item.id !== beside ? () => setPanel("compare") : undefined,
    onStopCompare: item.id === beside ? () => setBeside(null) : undefined,
    onAsk: () => { focusNext.current = true; },
  });

  const toast = undo && <Toast key={undo.text} text={undo.text} onUndo={undo.run} onDone={() => setUndo(null)} />;
  const siblings = stage ? listed.filter((e) => e.talk === stage.entry.talk) : [];
  const at = siblings.findIndex((e) => e.order === stage?.entry.order);
  const pager = stage && siblings.length > 1 && !(waiting && view === null) && (
    <nav className="pager" aria-label="Answers in this conversation">
      <span>{at + 1} of {siblings.length}</span>
      <button type="button" className="link" aria-disabled={at <= 0} onClick={() => { if (at > 0) goTo(siblings[at - 1].order); }}>Previous</button>
      <button type="button" className="link" aria-disabled={at === siblings.length - 1} onClick={() => { if (at < siblings.length - 1) goTo(siblings[at + 1].order); }}>Next</button>
    </nav>
  );
  const kind = PART_NAME[stage?.visuals.at(-1)?.component ?? ""];
  const coarse = matchMedia("(pointer: coarse)").matches;
  const hint = !stage ? "Type or speak" : picked ? (coarse ? "Ask about it" : "Ask about it, or say what to change")
    : kind && !pointed ? (coarse ? `Ask, or tap a ${kind}` : `Ask a follow-up, or click a ${kind} to ask about it`) : "Ask a follow-up";
  const recent = [...new Set(listed.map((e) => e.talk))].slice(-RECENT_TALKS).reverse().map((t) => listed.filter((e) => e.talk === t).at(-1)!);

  return (
    <ThemeContext value={theme}>
      <div className={`app${stage ? "" : " app-start"}${dropping ? " app-drop" : ""}${besideItem ? " app-wide" : ""}`} onDrop={drop}
        onDragOver={(e) => { if (e.dataTransfer.types.includes("Files")) { e.preventDefault(); setDropping(true); } }}
        onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropping(false); }}>
        <a className="skip" href="#prompt">Skip to the text box</a>
        <header className="top" inert={big}>
          <span className="wordmark">Intelligent UI</span>
          <nav aria-label="Main">
            {stage && <button type="button" className="link" onClick={() => { startNew(); input.current?.focus(); }}>New</button>}
            {listed.length > 0 && <button type="button" className="link" onClick={() => setPanel("history")}>History</button>}
            <button type="button" className="link" onClick={() => setPanel("settings")}>Settings</button>
          </nav>
        </header>
        {!online ? <p className="banner" role="alert">You're offline. Earlier answers still work; new questions need a connection.</p>
          : health === null && (
            <p className="banner problem" role="alert">The server is not running, so new questions won't work.{" "}
              <button type="button" className="link" onClick={refreshHealth}>Check again</button></p>
          )}
        {health?.mode === "demo" && <p className="banner quiet">Demo mode: every visual is a sample. Add OPENROUTER_API_KEY to server/.env for real answers.</p>}

        <main>
          {stage
            ? <Answer {...stage} said={said} old={old} pager={pager} big={big} onBig={setBig} actions={actions}
                beside={!besideItem ? undefined : earlier ? { item: earlier, from: "This is the version before.", same: true } : { item: besideItem, from: `From: ${besideEntry!.topic ?? besideEntry!.question}` }}
                from={stage.carried && main ? ownerOf(main, entries)?.question : undefined} onPutBack={(id) => { patch(id, { removed: false }); keepFocus(`figure-${id}`); }}
                onEdit={() => edit(stage.entry)} onReword={main && !working && !stage.carried ? () => reword(main) : undefined}
                onChoose={atNewest && !working ? (c) => void ask(c, { reply: true }) : undefined}
                onRetry={atNewest && !working ? () => retry(said!) : undefined} />
            : <>
                <h1 className="hello">Ask a question. <br />See the answer.</h1>
                <p className="can">Charts, tables, maps, diagrams, formulas and small tools. In English, Hindi or a mix.</p>
              </>}
        </main>

        <div className="dock" inert={big}>
          {panel !== "history" && toast}
          {waiting && (
            <p className="asked"><span className="asked-q" lang={langOf(waiting.question)}>{waiting.question}</span> <Waiting key={waiting.order} status={waiting.status} /></p>
          )}
          {stay && newest && !newest.pending && !atNewest && (
            <p className="toast" role="status">Your new answer is ready. <button type="button" className="link" onClick={() => { setView(null); setStay(false); }}>Show it</button></p>
          )}
          {pickBar}
          {replacing !== null && <p className="toast">This takes the place of the answer above. <button type="button" className="link" onClick={() => { setReplacing(null); input.current?.focus(); }}>Keep both</button></p>}
          <Composer agent={agent} text={text} onText={(t) => { setText(t); setNote(""); if (!t.trim()) setReplacing(null); }} note={note} last={alive.at(-1)?.question} onSend={(t) => void send(t)} onStop={stop}
            working={working} input={input} start={!stage} hint={hint}
            file={file} onFiles={(f) => void take(f)} onPaste={(t) => setFile(attach("Pasted text", t))} onDropFile={() => setFile(null)} />
        </div>

        {!stage && (
          <div className="examples">
            {recent.length > 0 && <h2 className="quiet small">Go on with</h2>}
            <ul aria-label={recent.length ? "Recent conversations" : "Examples"}>
              {recent.length
                ? recent.map((e) => (
                  <li key={e.order}><button type="button" onClick={() => goTo(e.order)}><span lang={langOf(e.question)}>{e.topic ?? e.question}</span><span className="small">{whenOf(e.talk)}</span></button></li>
                ))
                : EXAMPLES.map((ex) => (
                  <li key={ex.text}><button type="button" lang={langOf(ex.text)} onClick={() => void ask(ex.text, { kind: ex.kind })}>{ex.text}</button></li>
                ))}
            </ul>
            <p className="quiet small">When you talk or dictate, your voice goes to Deepgram to be written down.<span className="wide-only"> Press ? for the keys.</span></p>
          </div>
        )}
      </div>
      <History open={panel === "history" || panel === "compare"} choosing={panel === "compare"} onClose={() => setPanel(null)}
        entries={panel === "compare" ? others : listed} items={items} owner={(it) => ownerOf(it, entries)} talk={talk.current}
        viewing={stage?.entry.order} toast={panel === "history" && toast} problem={saveProblem}
        onPick={(order) => {
          if (panel === "compare") setBeside(items.filter((it) => comparable(it) && ownerOf(it, entries)?.order === order).at(-1)!.id);
          else goTo(order);
          setPanel(null);
        }} onForget={forget} onForgetTalk={forgetTalk} onClear={clearAll} />
      <Shortcuts open={panel === "keys"} onClose={() => setPanel(null)} />
      <SettingsDialog open={panel === "settings"} onClose={() => setPanel(null)} onSaved={refreshHealth} themePref={pref} onThemePref={setPref} />
    </ThemeContext>
  );
}
