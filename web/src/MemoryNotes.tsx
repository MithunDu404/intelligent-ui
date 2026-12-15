import { useEffect, useId, useState } from "react";
import { langOf } from "./entries.ts";
import { Icon, IconButton } from "./icons.tsx";
import { forgetNote, getMemory, keepNote, type Memory, type Note } from "./memory.ts";

/** Everything the agent remembers between chats, to read, add to and take away. */
export function MemoryNotes({ memory, onMemory, channels }: {
  memory: Memory | null; onMemory: (m: Memory) => void; channels: { id: string; name: string }[];
}) {
  const id = useId();
  const [text, setText] = useState("");
  const [where, setWhere] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [gone, setGone] = useState<Note | null>(null);     // the one just forgotten
  const [changing, setChanging] = useState<{ id: number; text: string } | null>(null);

  async function run(job: () => Promise<Memory>) {
    setBusy(true); setProblem("");
    try { onMemory(await job()); return true; }
    catch (e) { setProblem((e as Error).message); return false; }
    finally { setBusy(false); }
  }
  useEffect(() => { void run(getMemory); }, []);   // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { if (where && !channels.some((c) => c.id === where)) setWhere(""); }, [channels, where]);

  const notes = memory?.notes ?? [];
  const nameOf = (channel: string) => (channel ? channels.find((c) => c.id === channel)?.name ?? `${channel} (removed)` : "Everywhere");
  const places = [...new Set(notes.map((n) => n.channel))].sort((a, b) => Number(!!a) - Number(!!b) || a.localeCompare(b));
  return (
        <section className="connectors">
          <p className="muted small">Say “remember that…” in a chat, or write it here. The AI reads it with every question, so no passwords.</p>
          {memory && !memory.allowed && <div className="notice notice-warn" role="status"><Icon name="alert" /><span>Memory only works on the computer running the server.</span></div>}
          {!memory && busy && <p className="muted small" aria-busy="true">Loading…</p>}
          {places.map((p) => (
            <section key={p} className="notes">
              {(p || places.length > 1) && <h3>{nameOf(p)}</h3>}
              <ul className="keys-list">
                {notes.filter((n) => n.channel === p).map((n) => (
                  <li key={n.id} className="note">{changing?.id === n.id ? (
                    <form className="custom-row" onSubmit={(e) => { e.preventDefault(); void run(() => keepNote({ text: changing.text, channel: n.channel, replaces: n.id })).then((ok) => ok && setChanging(null)); }}>
                      <input type="text" aria-label="Change this note" autoFocus maxLength={300} autoComplete="off" value={changing.text} disabled={busy} onChange={(e) => setChanging({ id: n.id, text: e.target.value })} />
                      <button type="submit" className="btn btn-sm" disabled={busy || !changing.text.trim()}>Save</button>
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setChanging(null)}>Cancel</button>
                    </form>
                  ) : <><span lang={langOf(n.text)}>{n.text}</span>
                    <span className="note-acts">
                      <IconButton icon="pen" size={16} disabled={busy} label={`Change: ${n.text}`} title="Change" onClick={() => setChanging({ id: n.id, text: n.text })} />
                      <IconButton icon="trash" danger size={16} disabled={busy} label={`Forget: ${n.text}`} title="Forget" onClick={() => void run(() => forgetNote(n.id)).then((ok) => ok && setGone(n))} /></span></>}</li>
                ))}
              </ul>
            </section>
          ))}
          {gone && <p className="small" role="status">Forgotten. <button type="button" className="link" disabled={busy} onClick={() => void run(() => keepNote({ text: gone.text, channel: gone.channel })).then((ok) => ok && setGone(null))}>Undo</button></p>}
          {memory?.allowed && (
            <form className="memory-form" onSubmit={(e) => { e.preventDefault(); void run(() => keepNote({ text, channel: where })).then((ok) => ok && setText("")); }}>
              <label htmlFor={`${id}-text`} className="sr-only">Remember</label>
              <input id={`${id}-text`} type="text" maxLength={300} autoComplete="off" value={text} disabled={busy} placeholder="Something to remember" onChange={(e) => setText(e.target.value)} />
                {channels.length > 0 && <span className="select"><select aria-label="Where it counts" value={where} onChange={(e) => setWhere(e.target.value)}>
                  <option value="">Everywhere</option>{channels.map((c) => <option key={c.id} value={c.id}>Only in {c.name}</option>)}
                </select></span>}
                <button type="submit" className="btn btn-primary btn-sm" disabled={busy || !text.trim()}>Add</button>
            </form>
          )}
          {problem && <p className="problem small" role="alert">{problem}{!memory && <> <button type="button" className="link" disabled={busy} onClick={() => void run(getMemory)}>Try again</button></>}</p>}
        </section>
  );
}
