import { useState, type ReactNode } from "react";
import { langOf, type Entry, type Item } from "./entries.ts";
import { Icon, Kind } from "./icons.tsx";
import { searcher } from "./search.ts";

const SEARCH_FROM = 7;

export interface Channel { id: string; name: string }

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
export function Chats({ entries, items, owner, open, answering, channels, channel, channelOf, onChannel, onNew, onOpen, onDelete, onClear, onSettings, onConnectors, onMemory, onHide, hideLabel, children }: {
  entries: Entry[]; items: Item[]; owner: (item: Item) => Entry | undefined;
  /** The chat on the page, and the one being answered. */
  open: number; answering: number;
  /** Main ("") and one for each connected app, the one on the page, and the one an entry is in. */
  channels: Channel[]; channel: string; channelOf: (e: Entry) => string; onChannel: (id: string) => void;
  onNew: () => void; onOpen: (talk: number, order?: number) => void; onDelete: (talk: number) => void; onClear: () => void; onSettings: () => void; onConnectors: () => void; onMemory: () => void;
  onHide: () => void; hideLabel: string; children?: ReactNode;
}) {
  const [query, setQuery] = useState("");
  const [sure, setSure] = useState(false);
  const all = chatsOf(entries);
  const matches = query.trim() ? searcher(query, items, owner) : null;
  const found = matches ? all.map((c) => ({ ...c, hit: c.entries.filter(matches).at(-1) })).filter((c) => c.hit) : all.filter((c) => channelOf(c.entries[0]) === channel).map((c) => ({ ...c, hit: undefined }));
  const days = [...new Set(found.map((c) => dayOf(c.used)))];
  const drew = new Map<number, string>();   // what each chat drew last
  for (const it of items) { const home = owner(it); if (home && !it.removed && it.component) drew.set(home.talk, it.component); }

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
              <Icon name="channel" size={16} /><span className="chat-name">{c.name}</span></button></li>
          ))}</ul>
        </nav>
      )}
      <button type="button" className="chats-new" onClick={onNew}><Icon name="plus" size={18} /> New chat</button>
      {all.length >= SEARCH_FROM && (
        <label className="search"><Icon name="search" size={16} /><span className="sr-only">Search your chats</span>
          <input type="search" placeholder="Search" value={query} onChange={(e) => setQuery(e.target.value)} /></label>
      )}
      <nav className="chats-list" aria-label="Your chats">
        {days.map((day) => (
          <section key={day}>
            {!matches && <h2>{day}</h2>}
            <ul>
              {found.filter((c) => dayOf(c.used) === day).map(({ talk, entries: [first], hit }) => (
                <li key={talk} data-stay={`chat-${talk}`}>
                  <button type="button" className="chat-pick" aria-current={talk === open ? "page" : undefined} title={first.question.slice(0, 200)} onClick={() => onOpen(talk, hit?.order)}>
                    <Kind of={drew.get(talk)} />
                    <span className="chat-name" lang={langOf(first.question)}>{first.question}</span>
                    {hit && hit !== first && <span className="chat-more" lang={langOf(hit.question)}>{hit.question}</span>}
                    {matches && channels.length > 1 && <span className="chat-more">In {channels.find((c) => c.id === channelOf(first))!.name}</span>}
                    {talk === answering && <span className="chat-more">Answering</span>}
                  </button>
                  <button type="button" className="icon-btn chat-del" aria-label={`Delete: ${first.question.slice(0, 60)}`} title="Delete" onClick={() => onDelete(talk)}><Icon name="close" size={16} /></button>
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
          ? <p className="small">Delete {all.length === 1 ? "this chat" : `all ${all.length} chats`}?<br /><button type="button" className="link" autoFocus onClick={() => { setSure(false); onClear(); }}>Delete</button> <button type="button" className="link" onClick={() => setSure(false)}>Keep</button></p>
          : <p className="quiet small">Kept in this browser only. {all.length > 0 && <button type="button" className="link" onClick={() => setSure(true)}>Delete all</button>}</p>}
        <button type="button" className="link" onClick={onConnectors}>Connectors</button>
        <button type="button" className="link" onClick={onMemory}>Memory</button>
        <button type="button" className="link" onClick={onSettings}>Settings</button>
      </div>
    </div>
  );
}
