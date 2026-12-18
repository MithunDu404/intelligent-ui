import { mine } from "./space.ts";
import { ownerOf, unanswered, type Entry, type Item } from "./entries.ts";

/** Each conversation is kept under its own key, so two open tabs never overwrite each other. */
const PREFIX = () => mine("iui-talk-");

export interface Saved { entries: Entry[]; items: Item[] }
type Talk = Saved;

/** Whether what was read is a conversation that the page can show. */
function isTalk(t: Talk): boolean {
  return Array.isArray(t?.entries) && Array.isArray(t.items) && t.entries.every((e) => typeof e?.order === "number" && typeof e.talk === "number" && typeof e.question === "string" && typeof e.text === "string")
    && t.items.every((i) => typeof i?.id === "string" && typeof i.order === "number" && typeof i.req?.text === "string");
}

function readTalk(raw: string): Talk | null {
  try { const t = JSON.parse(raw) as Talk; return isTalk(t) ? t : null; } catch { return null; }
}

/** Gives every loaded entry an order below zero, oldest lowest, so new questions (1 and up) always come after. */
export function renumber(talks: Talk[]): Saved {
  const out: Saved = { entries: [], items: [] };
  let next = 0;
  for (const t of [...talks].sort((a, b) => b.entries[0].talk - a.entries[0].talk)) {
    const orders = [...t.entries, ...t.items].map((x) => x.order);
    const shift = next - 1 - Math.max(...orders);
    out.entries.unshift(...t.entries.map((e) => ({ ...e, order: e.order + shift })));
    out.items.unshift(...t.items.map((i) => ({
      ...i, order: i.order + shift, ...(i.versions && { versions: i.versions.map((v) => ({ ...v, ...(v.by !== undefined && { by: v.by + shift }), ...(v.words !== undefined && { words: v.words + shift }) })) }),
      ...(i.touched && { touched: i.touched.map((o) => o + shift) }),
    })));
    next = Math.min(...orders) + shift;
  }
  return out;
}

/** What is in storage now, as far as this tab knows, what this tab wrote there, and the very objects it wrote that from. */
export interface Store { seen: Map<number, string>; written: Map<number, string>; made?: Map<number, Talk> }

function byTalk(entries: Entry[], items: Item[], owner: (item: Item) => Entry | undefined): Map<number, Talk> {
  const talks = new Map<number, Talk>();
  for (const e of entries) {
    if (!talks.has(e.talk)) talks.set(e.talk, { entries: [], items: [] });
    talks.get(e.talk)!.entries.push(e);
  }
  for (const it of items) { const e = owner(it); if (e) talks.get(e.talk)?.items.push(it); }
  return talks;
}
const pack = ({ entries, items }: Talk) => JSON.stringify({ entries: entries.map(({ gone: _, ...e }) => unanswered(e)), items });
const same = (a: unknown[], b: unknown[]) => a.length === b.length && a.every((x, i) => x === b[i]);

/** Every conversation in storage, as it is written there and as what it says: null when that can't be read. */
const kept = () => Object.keys(localStorage).filter((k) => k.startsWith(PREFIX())).map((k) => { const raw = localStorage.getItem(k)!; return { raw, talk: readTalk(raw) }; });

/** Reads every conversation. One that can't be read is left where it is and counted in `damaged`. */
export function loadTalks(): Saved & Store & { damaged: number } {
  const seen = new Map<number, string>();
  const talks: Talk[] = [];
  let damaged = 0;
  for (const { raw, talk: t } of kept()) {
    if (!t) { damaged++; continue; }
    if (!t.entries.length) continue;
    talks.push(t);
    seen.set(t.entries[0].talk, raw);
  }
  const saved = renumber(talks);
  return { ...saved, damaged, seen, written: new Map(seen), made: byTalk(saved.entries, saved.items, (it) => ownerOf(it, saved.entries)) };
}

/** Writes the conversations that changed and drops the ones that are gone. One that another tab changed meanwhile is left
 *  alone and this tab's copy gets a new place: the result says from where to where. */
export function saveTalks({ entries, items }: Saved, owner: (item: Item) => Entry | undefined, store: Store): Map<number, number> {
  const { seen, written } = store;
  const made = store.made ??= new Map();
  const talks = byTalk(entries, items, owner);
  const changedElsewhere = (talk: number) => { const now = localStorage.getItem(PREFIX() + talk); return now !== null && now !== seen.get(talk); };
  for (const talk of [...written.keys()]) if (!talks.has(talk)) {
    if (!changedElsewhere(talk)) localStorage.removeItem(PREFIX() + talk);
    written.delete(talk); seen.delete(talk); made.delete(talk);
  }
  const moved = new Map<number, number>();
  for (const [talk, t] of talks) {
    const was = made.get(talk);
    if (was && same(was.entries, t.entries) && same(was.items, t.items)) continue;   // most chats, so a save costs what changed
    const json = pack(t);
    if (written.get(talk) === json) { made.set(talk, t); continue; }
    let to = talk;
    let text = json;
    if (changedElsewhere(talk)) {
      to = Math.max(Date.now(), ...talks.keys(), ...moved.values()) + 1;
      const t = JSON.parse(json) as Talk;
      text = JSON.stringify({ ...t, entries: t.entries.map((e) => ({ ...e, talk: to })) });
    }
    localStorage.setItem(PREFIX() + to, text);
    if (to !== talk) { moved.set(talk, to); written.delete(talk); seen.delete(talk); made.delete(talk); } else made.set(talk, t);
    written.set(to, text); seen.set(to, text);
  }
  return moved;
}

/** Every conversation that can be read as one file, to keep or to take to another browser, and how many can't. */
export function backup(): { text: string; damaged: number } {
  const all = kept();
  const talks = all.flatMap(({ talk }) => talk ?? []);
  return { text: JSON.stringify({ app: "Intelligent UI", talks }), damaged: all.length - talks.length };
}

/** Puts the conversations of such a file back, beside those that are here. Returns how many were new. */
export function restore(text: string): number {
  let talks: Talk[];
  try { talks = (JSON.parse(text) as { talks: Talk[] }).talks; } catch { throw new Error("That file isn't a copy of your chats."); }
  if (!Array.isArray(talks) || !talks.every(isTalk)) throw new Error("That file isn't a copy of your chats.");
  let added = 0;
  for (const t of talks.filter((x) => x.entries.length)) {
    const at = (to: number) => JSON.stringify({ ...t, entries: t.entries.map((e) => ({ ...e, talk: to })) });
    let to = t.entries[0].talk;
    while (localStorage.getItem(PREFIX() + to) !== null && localStorage.getItem(PREFIX() + to) !== at(to)) to++;
    if (localStorage.getItem(PREFIX() + to) !== null) continue;
    localStorage.setItem(PREFIX() + to, at(to));
    added++;
  }
  return added;
}
