import type { Turn } from "voice-agent";
import type { DrawRequest } from "./agent.ts";
import type { Attached } from "./attach.ts";
import { sameNumbers } from "./check-numbers.ts";
import { isListed } from "./connectors.ts";
import type { AnySpec } from "./spec-text.ts";
import type { KindHint } from "./text-client.ts";

/** One question and its answer. `order` is the question's turn id, so entries and visuals sort together. */
export interface Entry {
  order: number; question: string; spoken: boolean; text: string; status: string;
  pending: boolean; stopped: boolean; error?: string; note?: string; direct?: KindHint;
  /** When its conversation began. One conversation's entries share it. */
  talk: number;
  /** When it was asked. */
  at?: number;
  gone?: boolean;
  /** The name the user gave its conversation. Only its first message has one. */
  name?: string;
  /** The part of a visual the question was about. */
  about?: string;
  /** Answers to click, when the agent asked something back. */
  choices?: string[];
  /** A file that went along with the question. */
  file?: Attached;
  /** What was looked up or done in connected apps for it. */
  did?: Did[];
  /** What channels did for it, when it was asked in Main. */
  work?: Work[];
  /** The channel of its conversation, when that isn't Main. */
  channel?: string;
}
/** `said`: what the channel answered after a yes from a button; `failed` when that was a failure. */
export interface Work { id: number; channel: string; did: Did[]; said?: string; failed?: boolean }
/** `waiting` for the user's yes. Once that can't be given any more, it was not done. `dropped`: the user said no, or went on. */
export interface Did {
  step: number; tool: string; what: string; state: "running" | "waiting" | "done" | "failed" | "dropped";
  /** It changed something in the app, and what the app answered. */
  changes?: boolean; got?: string;
}
/** What an answer really changed in apps. */
export const changesIn = ({ did, work }: Pick<Entry, "did" | "work">): Did[] => [...(did ?? []), ...(work ?? []).flatMap((w) => w.did)].filter((d) => d.changes && d.state === "done");

/** One state of a visual. `by` is the question that made it; a change made by hand has none. */
export interface Version {
  component?: string; spec: unknown; req: DrawRequest;
  what: string; by?: number; marked?: string[];
  /** Numbers the user typed in by hand. */
  typed?: number[];
  /** A later question whose answer describes this version, when its own words were out of date. */
  words?: number;
}

/** A visual. Its own fields are the version being shown; `versions[at]` is the same one, once there is more than one. */
export interface Item extends Omit<Version, "what" | "by"> {
  id: string; order: number; streaming: boolean; failed?: string; removed?: boolean;
  versions?: Version[]; at?: number;
  /** A new version is being drawn, by this question. The one on the page stays until it is done. */
  changing?: number;
  /** Every question that did something to it. It stands in the reply to the last one. */
  touched?: number[];
  /** How much of its reply had been written when it was asked for. */
  after?: number;
}

const versionsOf = (item: Item): Version[] => item.versions
  ?? [{ component: item.component, spec: item.spec, req: item.req, marked: item.marked, typed: item.typed, what: "First version" }];

export const touch = (item: Item, by: number | undefined): Item => (by === undefined ? item : { ...item, touched: [...(item.touched ?? []), by] });
/** Adds a version after the one on show. Versions that had been undone are dropped, as Undo does everywhere. */
export function withVersion(item: Item, next: Version): Item {
  const versions = [...versionsOf(item).slice(0, (item.at ?? 0) + 1), next];
  return showVersion(touch({ ...item, versions }, next.by), versions.length - 1);
}
export function showVersion(item: Item, at: number): Item {
  const { component, spec, req, marked, typed } = item.versions![at];
  return { ...item, component, spec, req, marked, typed, at, failed: undefined };
}

/** A chat put away, or kept for later, can't be answered any more: what waited for a yes there was not done. */
export function unanswered(e: Entry): Entry {
  const left = (did: Did[]) => did.map((d) => (d.state === "waiting" ? { ...d, state: "dropped" as const, what: `Not done, left unanswered: ${d.what.replace(/\?$/, "")}` } : d));
  const waits = (did?: Did[]) => !!did?.some((d) => d.state === "waiting");
  if (!waits(e.did) && !e.work?.some((w) => waits(w.did))) return e;
  return { ...e, ...(e.did && { did: left(e.did) }), ...(e.work && { work: e.work.map((w) => ({ ...w, did: left(w.did) })) }) };
}

function didIn({ steps }: Turn, titles?: ReadonlyMap<string, string>): Did[] {
  return (steps ?? []).filter((s) => isListed(s.tool) && s.label).map(({ id, tool, label, status, changes, detail }) => {
    const cut = tool.indexOf("__");
    const [app, name] = cut < 0 ? [tool, ""] : [tool.slice(0, cut), tool.slice(cut + 2)];
    const plain = tool.replace(/_/g, " ");   // how the kit names a tool that failed
    const dropped = status === "failed" && /^(Cancelled|Not done): /.test(label);
    const named = titles?.get(tool) ?? (name ? `${app.replace(/_/g, " ")}: ${name.replace(/_/g, " ")}` : plain);
    const what = (status === "failed" && label.startsWith(plain) ? named + label.slice(plain.length) : label).replace(/\?$/, "");
    return { step: id, tool, what: what.charAt(0).toUpperCase() + what.slice(1), state: dropped ? "dropped" : status as Did["state"], ...(changes && { changes }), ...(detail && { got: detail }) };
  });
}

/** `titles`: what each app tool is called on the page, by the name the agent knows it by. */
export function entriesFrom(turns: Turn[], talk = 0, channel = "", titles?: ReadonlyMap<string, string>): Entry[] {
  const out: Entry[] = [];
  for (const t of turns) {
    // Gemini Live can answer before its words for the question arrive: the answer stands on its own.
    if (t.role === "user" || !out.length) {
      out.push({ order: t.id, question: t.role === "user" ? t.text : "", spoken: !!t.spoken, text: "", status: "", pending: false, stopped: false, talk, ...(channel && { channel }) });
    }
    if (t.role === "user") continue;
    const entry = out.at(-1)!;
    const running = t.steps?.find((s) => s.status === "running");
    const now = didIn(t, titles);
    const did = [...(entry.did ?? []).filter((d) => !(d.what.startsWith("Confirmed: ") && now.some((n) => n.tool === d.tool))), ...now];   // saying yes, and then doing it, are one thing
    Object.assign(entry, {
      text: [entry.text, t.text].filter(Boolean).join("\n\n"), status: running?.label ?? "Thinking",
      pending: !!t.pending, stopped: !!t.stopped, error: t.error, ...(did.length && { did }),
    } satisfies Partial<Entry>);
  }
  return out;
}

/** The first entry from this order on. Entries are kept in order, so halving finds it in a long history too. */
function entryFrom(order: number, entries: Entry[]): Entry | undefined {
  let [low, high] = [0, entries.length];
  while (low < high) { const mid = (low + high) >> 1; if (entries[mid].order >= order) high = mid; else low = mid + 1; }
  return entries[low];
}
/** The entry a visual belongs to. A question that was replaced while being answered hands its visuals to the next one. */
export const ownerOf = (item: Item, entries: Entry[]): Entry | undefined => entryFrom(item.order, entries);

/** Where a visual stands now, and every reply it has been in. It moves down to the last question that did something to it. */
export function placesOf(item: Item, entries: Entry[]): { home?: Entry; been: Entry[] } {
  const owner = ownerOf(item, entries);
  if (!owner || owner.gone) return { been: [] };
  const been = [item.order, item.changing, ...(item.touched ?? [])].flatMap((o) => (o === undefined ? [] : entryFrom(o, entries) ?? []))
    .filter((e, i, all) => !e.gone && e.talk === owner.talk && all.indexOf(e) === i).sort((a, b) => a.order - b.order);
  return { home: been.at(-1), been };
}

/** Takes back what these questions did to visuals, for when they are asked again or replaced. */
export function without(items: Item[], orders: Set<number>, entries: Entry[]): Item[] {
  const undone = (o: number | undefined) => { const e = o === undefined ? undefined : entryFrom(o, entries); return !!e && orders.has(e.order); };
  return items.map((it) => {
    const touched = it.touched?.filter((o) => !undone(o));
    const from = it.versions?.findIndex((v) => undone(v.by)) ?? -1;
    if (from < 1) return touched?.length === it.touched?.length ? it : { ...it, touched };
    const versions = it.versions!.slice(0, from);
    return { ...showVersion({ ...it, versions }, Math.min(it.at ?? 0, from - 1)), touched, ...(from === 1 && { versions: undefined, at: undefined }) };
  });
}

/** Whether the numbers in a visual changed after the words above it were written. */
export function outdated(item: Item, entry: Entry, entries: Entry[]): boolean {
  if (!item.versions || !entry.text) return false;
  const by = (o: number | undefined) => o !== undefined && entryFrom(o, entries) === entry;
  const made = Math.max(...item.versions.map((v, i) => (by(v.words) || by(v.by) ? i : -1)));
  const then = made >= 0 ? made : ownerOf(item, entries) === entry ? 0 : -1;
  return then >= 0 && entry.text !== `${item.versions[then].what}.` && differs(item, then, item.at ?? 0);
}
function differs(item: Item, then: number, now: number): boolean {
  if (then === now) return false;
  const [a, b] = [item.versions![then], item.versions![now]];
  return a.component !== "widget" && b.component !== "widget" && !sameNumbers(a.spec as AnySpec, b.spec as AnySpec);
}

/** A reply in pieces, in the order they were written: words, then the visual asked for at that point, then more words. */
export function pieces(text: string, visuals: Item[]): (string | Item)[] {
  const out: (string | Item)[] = [];
  let from = 0;
  const place = (it: Item) => (it.after !== undefined && !it.touched?.length ? Math.min(it.after, text.length) : text.length);
  for (const it of [...visuals].sort((a, b) => place(a) - place(b) || a.order - b.order)) {
    const words = text.slice(from, place(it)).trim();
    if (words) out.push(words);
    from = Math.max(from, place(it));
    out.push(it);
  }
  const rest = text.slice(from).trim();
  if (rest) out.push(rest);
  return out;
}

const SCRIPTS: [RegExp, string][] = [
  [/\p{Script=Devanagari}/u, "hi"], [/\p{Script=Bengali}/u, "bn"], [/\p{Script=Gurmukhi}/u, "pa"], [/\p{Script=Gujarati}/u, "gu"], [/\p{Script=Oriya}/u, "or"],
  [/\p{Script=Tamil}/u, "ta"], [/\p{Script=Telugu}/u, "te"], [/\p{Script=Kannada}/u, "kn"], [/\p{Script=Malayalam}/u, "ml"],
];
export const langOf = (text: string) => SCRIPTS.find(([re]) => re.test(text))?.[1];

/** What a conversation is called: the name it was given, or its first question. */
export const nameOf = (first: Entry) => first.name ?? first.question;

/** What to do about an error, when there is something to do. */
export function adviceFor(error: string): string | undefined {
  if (/credit|spending limit/i.test(error)) return "Add credit at openrouter.ai, or pick a cheaper model in Settings.";
  if (/budget/i.test(error)) return "Raise the limit in server/.env, then restart the server.";
  if (/\bkey\b|unauthori[sz]ed|\b401\b/i.test(error)) return "Check your OpenRouter key in Settings.";
  if (/failed to fetch|network|connection/i.test(error)) return "Check that the server is running and you are online.";
}
