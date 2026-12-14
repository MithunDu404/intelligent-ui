import { useId, useState } from "react";
import { deleteKey, saveKey, type KeyName, type KeyState, type SettingsState } from "./settings-client.ts";

const KEYS: { name: KeyName; title: string; does: string; get: string; contact?: boolean }[] = [
  { name: "openrouter", title: "OpenRouter", does: "Writes the answers and the visuals. This is the one you need.", get: "https://openrouter.ai/settings/keys" },
  { name: "deepgram", title: "Deepgram", does: "Hears you, for Talk and Dictate.", get: "https://console.deepgram.com" },
  { name: "sarvam", title: "Sarvam", does: "Speaks the answers aloud.", get: "https://dashboard.sarvam.ai" },
  { name: "youtube", title: "YouTube", does: "Finds videos. Free, about 100 searches a day. Optional.", get: "https://console.cloud.google.com/apis/library/youtube.googleapis.com" },
  { name: "wikimedia", title: "Wikimedia", does: "Finds free videos when there is no YouTube key. It needs no key, but asks for a way to reach you. Optional.", get: "https://foundation.wikimedia.org/wiki/Policy:Wikimedia_Foundation_User-Agent_Policy", contact: true },
];

const whereFrom = ({ source, ends }: KeyState) => (!source ? "Not added" : `${source === "env" ? "From server/.env" : "Added here"}${ends ? `, ends in ${ends}` : ""}`);

/** Your API keys. They go to this app's server and stay there; a saved key is never shown again. */
export function Keys({ state, onState }: { state: SettingsState; onState: (s: SettingsState) => void }) {
  return (
    <section className="settings-section" aria-labelledby="api-keys-h">
      <h3 id="api-keys-h">Keys</h3>
      <ul className="keys-list">{KEYS.map((k) => <Key key={k.name} {...k} now={state.keys[k.name]} editable={state.editable} onState={onState} />)}</ul>
      <p className="muted small">Kept in a file on the computer running this app, outside Git. A saved key is never shown again, not even here.</p>
    </section>
  );
}

function Key({ name, title, does, get, contact, now, editable, onState }: (typeof KEYS)[number] & { now: KeyState; editable: boolean; onState: (s: SettingsState) => void }) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [sure, setSure] = useState(false);   // about to remove it
  const [told, setTold] = useState<{ wrong: boolean; text: string } | null>(null);
  const id = useId();
  const what = contact ? "contact" : "key";

  async function run(job: () => Promise<SettingsState & { checked?: boolean }>, done: (s: { checked?: boolean }) => string) {
    setBusy(true); setTold(null);
    try {
      const s = await job();
      setValue(""); setOpen(false); setSure(false); setTold({ wrong: false, text: done(s) });
      onState(s);
    } catch (e) { setTold({ wrong: true, text: (e as Error).message }); }
    finally { setBusy(false); }
  }
  const save = () => run(() => saveKey(name, value), (s) => (s.checked ? "Saved. It works." : `Saved, but ${title} couldn't be reached to check it.`));

  return (
    <li>
      <div className="key-row">
        <div>
          <b>{title}</b>
          <p className="small muted">{does}</p>
          <p className="small"><span className={now.source ? "muted" : undefined}>{whereFrom(now)}</span></p>
        </div>
        {sure ? (
          <div className="key-acts" role="group" aria-label={`Remove the ${title} ${what}?`}>
            <button type="button" className="btn btn-sm" autoFocus disabled={busy} onClick={() => setSure(false)}>Keep it</button>
            <button type="button" className="btn btn-primary btn-sm" disabled={busy} aria-label={`Remove the ${title} ${what}`} onClick={() => void run(() => deleteKey(name), () => "Removed.")}>{busy ? "Removing…" : "Remove"}</button>
          </div>
        ) : editable && !open && (
          <div className="key-acts">
            <button type="button" className={now.source ? "link" : "btn btn-sm"} aria-label={`${now.source ? "Change" : "Add"} the ${title} ${what}`} onClick={() => { setTold(null); setOpen(true); }}>{now.source ? "Change" : `Add ${what}`}</button>
            {now.source === "settings" && <button type="button" className="link" disabled={busy} aria-label={`Remove the ${title} ${what}`} onClick={() => { setTold(null); setSure(true); }}>Remove</button>}
          </div>
        )}
      </div>
      {open && (
        <form className="key-form" onSubmit={(e) => { e.preventDefault(); void save(); }}>
          <label htmlFor={id} className="small">{contact ? "Your email address, website or User:Name. It is sent to Wikimedia with each search." : `Paste your ${title} key.`} <a href={get} target="_blank" rel="noopener noreferrer">{contact ? "Why they ask" : "Get one"}</a></label>
          <div className="custom-row">
            <input id={id} type={contact ? "text" : "password"} autoFocus autoComplete="off" spellCheck={false} data-1p-ignore data-lpignore="true" value={value} disabled={busy}
              aria-invalid={told?.wrong || undefined} aria-describedby={`${id}-told`} onChange={(e) => { setValue(e.target.value); setTold(null); }} />
            <button type="submit" className="btn btn-sm" disabled={busy || !value.trim()}>{busy ? "Checking…" : contact ? "Save" : "Save key"}</button>
            <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => { setOpen(false); setValue(""); setTold(null); }}>Cancel</button>
          </div>
        </form>
      )}
      <p id={`${id}-told`} className={told?.wrong ? "problem small" : "small"} role={told?.wrong ? "alert" : "status"}>{told?.text}</p>
    </li>
  );
}
