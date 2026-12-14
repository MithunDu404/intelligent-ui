import { useState, type ReactNode } from "react";
import { langOf, nameOf, type Entry, type Item } from "./entries.ts";
import { Icon, Kind } from "./icons.tsx";
import { searcher } from "./search.ts";

const SEARCH_FROM = 7;
const NAME_CHARS = 80;

export interface Channel { id: string; name: string; on?: boolean; problem?: string | null }

export interface Chat { talk: number; used: number; entries: Entry[] }

/** The chats, the one used last first. */
export function chatsOf(entries: Entry[]): Chat[] {
  const out = new Map<number, Chat>();
  for (const e of entries) {
    const chat = out.get(e.talk) ?? { talk: e.talk, used: e.talk, entries: [] };
    chat.entries.push(e);
    chat.used = Math.max(chat.used, e.at ?? 0);
    out.set(e.talk, chat);
  }
  return [...out.values()].sort((a, b) => b.used - a.used);
}

export function dayOf(time: number, now = new Date()): string {
  const midnight = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((midnight(now) - midnight(new Date(time))) / 86_400_000);
  return days <= 0 ? "Today" : days === 1 ? "Yesterday" : days < 7 ? "This week" : "Earlier";
}

/** The sidebar: every chat kept in this browser, and the ways into the app. */
export function Chats({ entries, items, owner, open, answering, channels, channel, channelOf, onChannel, onNew, onOpen, onRename, onDelete, onClear, onSettings, onConnectors, onMemory, onHide, hideLabel, children }: {
  entries: Entry[]; items: Item[]; owner: (item: Item) => Entry | undefined;
  /** The chat on the page, and the one being answered. */
  open: number; answering: number;
  /** Main ("") and one for each connected app, the one on the page, and the one an entry is in. */
  channels: Channel[]; channel: string; channelOf: (e: Entry) => string; onChannel: (id: string) => void;
  onNew: () => void; onOpen: (talk: number, order?: number) => void; onRename: (talk: number, name: string) => void; onDelete: (talk: number) => void; onClear: () => void; onSettings: () => void; onConnectors: () => void; onMemory: () => void;
  onHide: () => void; hideLabel: string; children?: ReactNode;
}) {
  const [query, setQuery] = useState("");
  const [sure, setSure] = useState(false);
  const [naming, setNaming] = useState<number | null>(null);   // the chat whose name is being typed
  const all = chatsOf(entries);
  const matches = query.trim() ? searcher(query, items, owner) : null;
  const found = matches ? all.map((c) => ({ ...c, hit: c.entries.filter(matches).at(-1) })).filter((c) => c.hit) : all.filter((c) => channelOf(c.entries[0]) === channel).map((c) => ({ ...c, hit: undefined }));
  const days = [...new Set(found.map((c) => dayOf(c.used)))];
  const drew = new Map<number, string>();   // what each chat drew last
  for (const it of items) { const home = owner(it); if (home && !it.removed && it.component) drew.set(home.talk, it.component); }

  function named(talk: number, box: HTMLInputElement) {
    if (box.value !== box.defaultValue) onRename(talk, box.value);
    setNaming(null);
  }
  return (
    <div className="chats">
      <div className="chats-head">
        <span className="wordmark">Intelligent UI</span>
        <button type="button" className="icon-btn" aria-label={hideLabel} title={hideLabel} onClick={onHide}><Icon name="menu" size={20} /></button>
      </div>
      {channels.length > 1 && (
        <nav className="channels" aria-label="Channels">
          <ul>{channels.map((c) => (
            <li key={c.id}><button type="button" className="chat-pick" aria-current={c.id === channel ? "page" : undefined} onClick={() => onChannel(c.id)}>
              <Icon name="channel" size={16} /><span className="chat-name" lang={langOf(c.name)}>{c.name}</span>
              {c.on === false ? <span className="chat-more">Switched off</span> : c.problem && <span className="chat-more">Needs attention</span>}</button></li>
          ))}</ul>
        </nav>
      )}
      <button type="button" className="chats-new" onClick={onNew}><Icon name="plus" size={18} /> New chat</button>
      {all.length >= SEARCH_FROM && (
        <label className="search"><Icon name="search" size={16} /><span className="sr-only">Search your chats</span>
          <input type="search" placeholder="Search" value={query} onChange={(e) => setQuery(e.target.value)} /></label>
      )}
      <nav className="chats-list" aria-label="Your chats">
        <p className="sr-only" role="status">{matches && `${found.length} chat${found.length === 1 ? "" : "s"} found`}</p>
        {days.map((day) => (
          <section key={day}>
            {!matches && <h2>{day}</h2>}
            <ul>
              {found.filter((c) => dayOf(c.used) === day).map(({ talk, entries: [first], hit }) => (
                <li key={talk} data-stay={`chat-${talk}`}>
                  {naming === talk ? (
                    <form className="chat-rename" onSubmit={(e) => { e.preventDefault(); named(talk, e.currentTarget.elements[0] as HTMLInputElement); }}>
                      <input aria-label="Name of this chat" autoFocus defaultValue={nameOf(first).slice(0, NAME_CHARS)} maxLength={NAME_CHARS} autoComplete="off" onFocus={(e) => e.target.select()}
                        onBlur={(e) => named(talk, e.target)}
                        onKeyDown={(e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); e.currentTarget.value = e.currentTarget.defaultValue; setNaming(null); } }} />
                    </form>
                  ) : <>
                  <button type="button" className="chat-pick" aria-current={talk === open ? "page" : undefined} title={nameOf(first).slice(0, 200)} onClick={() => onOpen(talk, hit?.order)}>
                    <Kind of={drew.get(talk)} />
                    <span className="chat-name" lang={langOf(nameOf(first))}>{nameOf(first)}</span>
                    {hit && hit !== first && <span className="chat-more" lang={langOf(hit.question)}>{hit.question}</span>}
                    {matches && channels.length > 1 && <span className="chat-more">In {channels.find((c) => c.id === channelOf(first))!.name}</span>}
                    {talk === answering && <span className="chat-more">Answering</span>}
                  </button>
                  <span className="chat-acts">
                    <button type="button" className="icon-btn" aria-label={`Rename: ${nameOf(first).slice(0, 60)}`} title="Rename" onClick={() => setNaming(talk)}><Icon name="pen" size={15} /></button>
                    <button type="button" className="icon-btn" aria-label={`Delete: ${nameOf(first).slice(0, 60)}`} title="Delete" onClick={() => onDelete(talk)}><Icon name="close" size={16} /></button>
                  </span></>}
                </li>
              ))}
            </ul>
          </section>
        ))}
        {!found.length && <p className="quiet small">{matches ? "Nothing matches." : "Your chats will be listed here."}</p>}
      </nav>
      <div className="chats-foot">
        {children}
        {sure
          ? <p className="small">Delete {all.length === 1 ? "this chat" : `all ${all.length} chats`}{all.length > 1 && channels.length > 1 && ", in every channel"}?<br /><button type="button" className="link" autoFocus onClick={() => { setSure(false); onClear(); }}>Delete</button> <button type="button" className="link" onClick={() => setSure(false)}>Keep</button></p>
          : <p className="quiet small">Kept in this browser only. {all.length > 0 && <button type="button" className="link" onClick={() => setSure(true)}>Delete all</button>}</p>}
        <button type="button" className="link" onClick={onConnectors}>Connectors</button>
        <button type="button" className="link" onClick={onMemory}>Memory</button>
        <button type="button" className="link" onClick={onSettings}>Settings</button>
      </div>
    </div>
  );
}
