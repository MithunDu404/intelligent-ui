import { useEffect, useId, useState } from "react";
import { langOf } from "./entries.ts";
import { Icon } from "./icons.tsx";
import { forgetNote, getMemory, keepNote, type Memory, type Note } from "./memory.ts";
import { useDialog } from "./use-dialog.ts";

/** Everything the agent remembers between chats, to read, add to and take away. */
export function MemoryDialog({ open, onClose, memory, onMemory, channels }: {
  open: boolean; onClose: () => void; memory: Memory | null; onMemory: (m: Memory) => void; channels: { id: string; name: string }[];
}) {
  const dialog = useDialog(open, onClose);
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
  useEffect(() => { if (open) { setGone(null); setChanging(null); void run(getMemory); } }, [open]);   // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { if (where && !channels.some((c) => c.id === where)) setWhere(""); }, [channels, where]);

  const notes = memory?.notes ?? [];
  const nameOf = (channel: string) => (channel ? channels.find((c) => c.id === channel)?.name ?? `${channel} (removed)` : "Everywhere");
  const places = [...new Set(notes.map((n) => n.channel))].sort((a, b) => Number(!!a) - Number(!!b) || a.localeCompare(b));
  return (
    <dialog {...dialog} className="settings" aria-labelledby={`${id}-h`} onClose={onClose}>
      <div className="settings-inner">
        <header className="settings-head">
          <h2 id={`${id}-h`}>Memory</h2>
          <button type="button" className="icon-btn" aria-label="Close memory" onClick={onClose}><Icon name="close" /></button>
        </header>
        <section className="connectors">
          <p className="muted">What is remembered from one chat to the next. Say “remember that…” in a chat, or write it here.</p>
          {memory && !memory.allowed && <div className="notice notice-warn" role="status"><Icon name="alert" /><span>Memory only works on the computer running the server.</span></div>}
          {!memory && busy && <p className="muted small" aria-busy="true">Loading…</p>}
          {memory?.allowed && !notes.length && <p className="muted small">Nothing yet.</p>}
          {places.map((p) => (
            <section key={p} className="notes">
              <h3>{nameOf(p)}</h3>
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
                      <button type="button" className="link small" disabled={busy} aria-label={`Change: ${n.text}`} onClick={() => setChanging({ id: n.id, text: n.text })}>Change</button>
                      <button type="button" className="link small" disabled={busy} aria-label={`Forget: ${n.text}`} onClick={() => void run(() => forgetNote(n.id)).then((ok) => ok && setGone(n))}>Forget</button></span></>}</li>
                ))}
              </ul>
            </section>
          ))}
          {gone && <p className="small" role="status">Forgotten. <button type="button" className="link" disabled={busy} onClick={() => void run(() => keepNote({ text: gone.text, channel: gone.channel })).then((ok) => ok && setGone(null))}>Undo</button></p>}
          {memory?.allowed && (
            <form className="connector-form" onSubmit={(e) => { e.preventDefault(); void run(() => keepNote({ text, channel: where })).then((ok) => ok && setText("")); }}>
              <label htmlFor={`${id}-text`}>Remember</label>
              <input id={`${id}-text`} type="text" maxLength={300} autoComplete="off" value={text} disabled={busy} placeholder="Answer me in short points" onChange={(e) => setText(e.target.value)} />
              <p className="connector-acts">
                {channels.length > 0 && <span className="select"><select aria-label="Where it counts" value={where} onChange={(e) => setWhere(e.target.value)}>
                  <option value="">Everywhere</option>{channels.map((c) => <option key={c.id} value={c.id}>Only in {c.name}</option>)}
                </select></span>}
                <button type="submit" className="btn btn-primary btn-sm" disabled={busy || !text.trim()}>Remember</button>
              </p>
            </form>
          )}
          {problem && <p className="problem small" role="alert">{problem}{!memory && <> <button type="button" className="link" disabled={busy} onClick={() => void run(getMemory)}>Try again</button></>}</p>}
          <p className="muted small">Kept on this computer, outside Git. It goes to your conversation model with each question, so never put passwords or card numbers here.</p>
        </section>
      </div>
    </dialog>
  );
}
