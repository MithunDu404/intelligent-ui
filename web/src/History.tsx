import { useEffect, useState, type ReactNode } from "react";
import { langOf, type Entry, type Item } from "./entries.ts";
import { COMPONENT_META, Icon } from "./icons.tsx";
import { copyText, type AnySpec } from "./spec-text.ts";
import { useDialog } from "./use-dialog.ts";

const SEARCH_FROM = 7;
const firstLine = (text: string) => text.replace(/[*_`#]/g, "").split("\n")[0];

export function whenOf(talk: number, now = new Date()): string {
  const d = new Date(talk);
  const time = d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  const midnight = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((midnight(now) - midnight(d)) / 86_400_000);
  if (days === 0) return `Today, ${time}`;
  if (days === 1) return `Yesterday, ${time}`;
  return d.toLocaleDateString(undefined, { day: "numeric", month: "short", ...(d.getFullYear() !== now.getFullYear() && { year: "numeric" }) });
}

/** Every answer kept in this browser, by conversation, newest first. `choosing` one to compare with offers nothing else. */
export function History({ open, choosing = false, onClose, entries, items, owner, talk, viewing, toast, problem, onPick, onForget, onForgetTalk, onClear }: {
  open: boolean; choosing?: boolean; onClose: () => void; entries: Entry[]; items: Item[]; owner: (item: Item) => Entry | undefined; talk: number; viewing?: number;
  toast: ReactNode; problem: string; onPick: (order: number) => void; onForget: (order: number) => void; onForgetTalk: (talk: number) => void; onClear: () => void;
}) {
  const dialog = useDialog(open, onClose);
  const [query, setQuery] = useState("");
  const [sure, setSure] = useState(false);
  useEffect(() => { if (open) { setQuery(""); setSure(false); } }, [open]);

  const kinds = new Map<number, string>();
  const data = new Map<number, string>();   // what is in each answer's visuals, to search
  if (open) for (const it of items) {
    const label = COMPONENT_META[it.component ?? ""]?.label;
    const e = owner(it);
    if (e && label && !it.removed) kinds.set(e.order, it.versions ? `${label}, ${it.versions.length} versions` : label);
    if (e && label && query && it.spec && it.component !== "widget" && !it.failed) data.set(e.order, `${data.get(e.order) ?? ""} ${(it.spec as { title?: string }).title ?? ""} ${copyText(it.spec as AnySpec)}`);
  }
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const found = entries.filter((e) => {
    const all = `${e.topic ?? ""} ${e.question} ${e.text} ${kinds.get(e.order) ?? ""} ${e.file?.name ?? ""} ${data.get(e.order) ?? ""}`.toLowerCase();
    return words.every((w) => all.includes(w));
  });
  const talks = [...new Set(found.map((e) => e.talk))].reverse();

  return (
    <dialog {...dialog} className="sheet" aria-labelledby="history-title" onClose={onClose}>
      <div className="sheet-inner">
        <header className="sheet-head">
          <h2 id="history-title">{choosing ? "Compare with" : "History"}</h2>
          <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}><Icon name="close" size={20} /></button>
        </header>
        {problem && <p className="problem" role="alert">{problem}</p>}
        {entries.length >= SEARCH_FROM && (
          <label className="search"><Icon name="search" size={16} /><span className="sr-only">Search History</span>
            <input type="search" placeholder="Search" value={query} onChange={(e) => setQuery(e.target.value)} /></label>
        )}
        {talks.map((t) => (
          <section key={t}>
            <h3>{t === talk ? "This conversation" : whenOf(t)}
              {!choosing && !query && found.filter((e) => e.talk === t).length > 1 && <button type="button" className="link" onClick={() => onForgetTalk(t)}>Delete conversation</button>}</h3>
            <ol className="past">
              {found.filter((e) => e.talk === t).reverse().map((e) => {
                const kind = kinds.get(e.order);
                const line = firstLine(e.text) || e.error || e.note || (e.pending ? "Answering" : "");
                return (
                  <li key={e.order}>
                    <button type="button" className="past-pick" aria-current={e.order === viewing || undefined} onClick={() => onPick(e.order)}>
                      <span className="past-q" lang={langOf(e.topic ?? e.question)}>{e.topic ?? e.question}</span>
                      <span className="past-a" lang={langOf(e.text)}>{e.file && <b>{e.file.name}. </b>}{kind && <b>{kind}</b>}{kind && line ? ". " : ""}{line}</span>
                    </button>
                    {!e.pending && !choosing && (
                      <button type="button" className="icon-btn past-del" aria-label={`Delete: ${e.question.slice(0, 60)}`} title="Delete"
                        onClick={() => onForget(e.order)}><Icon name="close" size={16} /></button>
                    )}
                  </li>
                );
              })}
            </ol>
          </section>
        ))}
        {!found.length && <p className="quiet past-none">{entries.length ? "Nothing matches." : "Nothing here yet."}</p>}
        {!choosing && <footer className="sheet-foot">
          {toast}
          {sure
            ? <p className="small">Delete {entries.length === 1 ? "this answer" : `all ${entries.length} answers`}? <button type="button" className="link" autoFocus onClick={onClear}>Delete them</button> <button type="button" className="link" onClick={() => setSure(false)}>Keep them</button></p>
            : <p className="quiet small">Kept in this browser only.{" "}
              {entries.length > 0 && <button type="button" className="link" onClick={() => setSure(true)}>Clear everything</button>}</p>}
        </footer>}
      </div>
    </dialog>
  );
}
