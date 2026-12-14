import { memo, useEffect, useRef, useState } from "react";
import { langOf, type Entry, type Item } from "./entries.ts";
import { COMPONENT_META, Icon } from "./icons.tsx";
import { closedStill } from "./late.tsx";
import { searcher } from "./search.ts";
import { useDialog } from "./use-dialog.ts";

const SEARCH_FROM = 7;

/** Chooses a second visual to put next to the first. `choices` is newest first, with the question each was made for. */
export const CompareWith = memo(function CompareWith({ open, choices: now, talk, onClose, onPick }: {
  open: boolean; choices: { item: Item; entry: Entry }[]; talk: number; onClose: () => void; onPick: (id: string) => void;
}) {
  const dialog = useDialog(open, onClose);
  const last = useRef(now);
  if (open) last.current = now;
  const choices = last.current;   // still there while it fades away
  const [query, setQuery] = useState("");
  useEffect(() => { if (open) setQuery(""); }, [open]);
  const matches = query.trim() ? searcher(query, choices.map((c) => c.item), (it) => choices.find((c) => c.item === it)?.entry) : null;
  const found = choices.filter((c) => !matches || matches(c.entry));
  const groups: [string, typeof found][] = [["In this chat", found.filter((c) => c.entry.talk === talk)], ["In other chats", found.filter((c) => c.entry.talk !== talk)]];
  return (
    <dialog {...dialog} className="sheet" aria-labelledby="compare-title" onClose={onClose}>
      <div className="sheet-inner">
        <header className="sheet-head">
          <h2 id="compare-title">Compare with</h2>
          <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}><Icon name="close" size={20} /></button>
        </header>
        {choices.length >= SEARCH_FROM && (
          <label className="search"><Icon name="search" size={16} /><span className="sr-only">Search</span>
            <input type="search" placeholder="Search" value={query} onChange={(e) => setQuery(e.target.value)} /></label>
        )}
        {groups.map(([name, list]) => list.length > 0 && (
          <section key={name}>
            <h3>{name}</h3>
            <ol className="past">
              {list.map(({ item, entry }) => {
                const title = (item.spec as { title?: string }).title;
                return (
                  <li key={item.id}>
                    <button type="button" className="past-pick" onClick={() => onPick(item.id)}>
                      <span className="past-q" lang={langOf(title ?? entry.question)}>{title ?? entry.question}</span>
                      <span className="past-a" lang={langOf(entry.question)}>{COMPONENT_META[item.component ?? ""]?.label}. {entry.question}</span>
                    </button>
                  </li>
                );
              })}
            </ol>
          </section>
        ))}
        {!found.length && <p className="quiet past-none">Nothing matches.</p>}
      </div>
    </dialog>
  );
}, closedStill);
