import type { Turn } from "voice-agent";
import type { DrawRequest } from "./agent.ts";
import type { Attached } from "./attach.ts";
import { sameNumbers } from "./check-numbers.ts";
import type { AnySpec } from "./spec-text.ts";
import type { KindHint } from "./text-client.ts";

/** One question and its answer. `order` is the question's turn id, so entries and visuals sort together. */
export interface Entry {
  order: number; question: string; spoken: boolean; text: string; status: string;
  pending: boolean; stopped: boolean; error?: string; note?: string; direct?: KindHint;
  /** When its conversation began. One conversation's entries share it. */
  talk: number;
  gone?: boolean;
  /** The part of a visual the question was about. */
  about?: string;
  /** Answers to click, when the agent asked something back. */
  choices?: string[];
  /** Set when this only answered what the agent asked back: the question it all began with. */
  topic?: string;
  /** The agent asked something back and the next question answered it, so this one is part of that. */
  answered?: boolean;
  /** A file that went along with the question. */
  file?: Attached;
}

/** One state of a visual. `by` is the question that made it; a change made by hand has none. */
export interface Version {
  component?: string; spec: unknown; req: DrawRequest; stale: boolean;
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
  /** Every question that did something to it, so each stays with the answer this visual belongs to. */
  touched?: number[];
}

const versionsOf = (item: Item): Version[] => item.versions
  ?? [{ component: item.component, spec: item.spec, req: item.req, stale: item.stale, marked: item.marked, typed: item.typed, what: "First version" }];

export const touch = (item: Item, by: number | undefined): Item => (by === undefined ? item : { ...item, touched: [...(item.touched ?? []), by] });
/** Adds a version after the one on show. Versions that had been undone are dropped, as Undo does everywhere. */
export function withVersion(item: Item, next: Version): Item {
  const versions = [...versionsOf(item).slice(0, (item.at ?? 0) + 1), next];
  return showVersion(touch({ ...item, versions }, next.by), versions.length - 1);
}
export function showVersion(item: Item, at: number): Item {
  const { component, spec, req, stale, marked, typed } = item.versions![at];
  return { ...item, component, spec, req, stale, marked, typed, at, failed: undefined };
}

export function entriesFrom(turns: Turn[], talk = 0): Entry[] {
  const out: Entry[] = [];
  for (const t of turns) {
    if (t.role === "user") {
      out.push({ order: t.id, question: t.text, spoken: !!t.spoken, text: "", status: "", pending: false, stopped: false, talk });
      continue;
    }
    const entry = out.at(-1);
    if (!entry) continue;
    const running = t.steps?.find((s) => s.status === "running");
    Object.assign(entry, {
      text: [entry.text, t.text].filter(Boolean).join("\n\n"), status: running?.label ?? "Thinking",
      pending: !!t.pending, stopped: !!t.stopped, error: t.error,
    } satisfies Partial<Entry>);
  }
  return out;
}

/** The entry a visual belongs to. A question that was replaced while being answered hands its visuals to the next one. */
export function ownerOf(item: Item, entries: Entry[]): Entry | undefined {
  return entries.find((e) => e.order >= item.order);
}

/** Questions that only changed an earlier answer's visual, with the answer each belongs to. They have no page of their own. */
export function foldsOf(items: Item[], entries: Entry[]): Map<Entry, Entry> {
  const owners = items.map((it) => ownerOf(it, entries));
  const own = new Set(owners);
  const folds = new Map<Entry, Entry>();
  items.forEach((it, i) => {
    for (const by of [it.changing, ...(it.touched ?? []), ...(it.versions ?? []).map((v) => v.by)]) {
      const e = by === undefined ? undefined : entries.find((x) => x.order >= by);
      const owner = owners[i];
      if (e && owner && !own.has(e)) folds.set(e, owner);
    }
  });
  return folds;
}

/** The question whose words go with the version on show: the last one that led to it and had something to say. A change that
 *  the app only confirmed ("Without Jul.") keeps the words before it. `old` when the numbers changed after they were written. */
export function wordsFor(entry: Entry, visuals: Item[], entries: Entry[]): { said: Entry; old: boolean } {
  const item = visuals.at(-1);
  if (!item || ownerOf(item, entries) !== entry) return { said: entry, old: false };
  const asker = (by: number | undefined) => (by === undefined ? undefined : entries.find((e) => e.order >= by));
  const changing = asker(item.changing);
  if (changing) return { said: changing, old: false };
  const at = item.at ?? 0;
  for (let i = at; i >= 0 && item.versions; i--) {
    const { by, what, words } = item.versions[i];
    const reworded = asker(words);
    if (reworded) return { said: reworded, old: differs(item, i, at) };
    const e = asker(by);
    const own = e && e !== entry && (e.error || e.note || (e.text && e.text !== `${what}.`));
    if (own) return { said: e, old: differs(item, i, at) };
  }
  return { said: entry, old: differs(item, 0, at) };
}
function differs(item: Item, then: number, now: number): boolean {
  if (then === now) return false;
  const [a, b] = [item.versions![then], item.versions![now]];
  return a.component !== "widget" && b.component !== "widget" && !sameNumbers(a.spec as AnySpec, b.spec as AnySpec);
}

/** Whether a question answers what the agent asked back: an offered answer, or a few words that ask nothing new. */
export function isReply(question: string, choices: string[]): boolean {
  const q = question.trim().toLowerCase();
  const words = q.split(/\s+/).length;
  const offered = choices.some((c) => ` ${q.replace(/[.,!?।]/g, " ")} `.replace(/\s+/g, " ").includes(` ${c.toLowerCase()} `));
  return choices.some((c) => c.toLowerCase() === q) || (offered && words <= 8)
    || (words <= 3 && !/\?$|^(what|which|why|how|show|make|where|who|when|draw|compare|plot)\b/.test(q));
}

export interface Stage { entry: Entry; visuals: Item[]; carried: boolean; removed?: Item[] }

/** What the page shows: an answer with its visuals, or with the last one of its conversation when it has none of its own. */
export function stageFor(entries: Entry[], items: Item[], order: number): Stage | null {
  const at = entries.findIndex((e) => e.order === order);
  if (at < 0) return null;
  const visible = items.filter((it) => !it.removed);
  const own = items.filter((it) => ownerOf(it, entries) === entries[at]);
  if (own.length) return { entry: entries[at], visuals: own.filter((it) => !it.removed), removed: own.filter((it) => it.removed), carried: false };
  for (let i = at - 1; i >= 0 && entries[i].talk === entries[at].talk; i--) {
    if (entries[i].gone) continue;
    const before = visible.filter((it) => ownerOf(it, entries) === entries[i]);
    if (before.length) return { entry: entries[at], visuals: before, carried: true };
  }
  return { entry: entries[at], visuals: [], carried: false };
}

const SCRIPTS: [RegExp, string][] = [
  [/\p{Script=Devanagari}/u, "hi"], [/\p{Script=Bengali}/u, "bn"], [/\p{Script=Gurmukhi}/u, "pa"], [/\p{Script=Gujarati}/u, "gu"], [/\p{Script=Oriya}/u, "or"],
  [/\p{Script=Tamil}/u, "ta"], [/\p{Script=Telugu}/u, "te"], [/\p{Script=Kannada}/u, "kn"], [/\p{Script=Malayalam}/u, "ml"],
];
export const langOf = (text: string) => SCRIPTS.find(([re]) => re.test(text))?.[1];

/** What to do about an error, when there is something to do. */
export function adviceFor(error: string): string | undefined {
  if (/credit|spending limit/i.test(error)) return "Add credit at openrouter.ai, or pick a cheaper model in Settings.";
  if (/budget/i.test(error)) return "Raise the limit in server/.env, then restart the server.";
  if (/\bkey\b|unauthori[sz]ed|\b401\b/i.test(error)) return "Check OPENROUTER_API_KEY in server/.env, then restart the server.";
  if (/failed to fetch|network|connection/i.test(error)) return "Check that the server is running and you are online.";
}
