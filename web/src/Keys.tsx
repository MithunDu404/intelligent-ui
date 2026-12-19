import { useId, useState } from "react";
import { Icon, IconButton, Tile, type IconName } from "./icons.tsx";
import { deleteKey, saveKey, type KeyName, type KeyState, type SettingsState } from "./settings-client.ts";

const KEYS: { name: KeyName; icon: IconName; title: string; does: string; get: string; contact?: boolean }[] = [
  { name: "openrouter", icon: "model", title: "OpenRouter", does: "Answers and visuals. The one you need.", get: "https://openrouter.ai/settings/keys" },
  { name: "deepgram", icon: "mic", title: "Deepgram", does: "Writes down what you say. Your voice goes there.", get: "https://console.deepgram.com" },
  { name: "sarvam", icon: "talk", title: "Sarvam", does: "Speaks the answers.", get: "https://dashboard.sarvam.ai" },
  { name: "gemini", icon: "chat", title: "Google AI Studio", does: "Hears you, talks live and makes quick choices, if picked under Voice and Quick choices. Free tier: Google may use what you send.", get: "https://aistudio.google.com/apikey" },
  { name: "youtube", icon: "play", title: "YouTube", does: "Finds videos. Optional.", get: "https://console.cloud.google.com/apis/library/youtube.googleapis.com" },
  { name: "wikimedia", icon: "image", title: "Wikimedia", does: "Finds free videos. It only asks for a way to reach you. Optional.", get: "https://foundation.wikimedia.org/wiki/Policy:Wikimedia_Foundation_User-Agent_Policy", contact: true },
];

const whereFrom = ({ source, ends }: KeyState) => (source ? `${ends ? `•••• ${ends}` : "Added"}${source === "env" ? ", from server/.env" : ""}` : "");

/** Your API keys. They go to this app's server and stay there; a saved key is never shown again. */
export function Keys({ state, onState }: { state: SettingsState; onState: (s: SettingsState) => void }) {
  return (
    <>
      <p className="muted small">{state.hosted
        ? "They stay in this browser and go along with each request; the server never keeps them. Add them again on another device."
        : "They stay on the computer running this app."}</p>
      <ul className="keys-list">{KEYS.map((k) => <Key key={k.name} {...k} now={state.keys[k.name]} editable={state.editable} onState={onState} />)}</ul>
    </>
  );
}

function Key({ name, icon, title, does, get, contact, now, editable, onState }: (typeof KEYS)[number] & { now: KeyState; editable: boolean; onState: (s: SettingsState) => void }) {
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
        <Tile icon={icon} />
        <div>
          <b>{title}</b>
          <p className="small muted">{does}</p>
          {now.source && <p className="small muted key-ends"><Icon name="check" size={14} />{whereFrom(now)}</p>}
        </div>
        {sure ? (
          <div className="key-acts" role="group" aria-label={`Remove the ${title} ${what}?`}>
            <button type="button" className="btn btn-sm" autoFocus disabled={busy} onClick={() => setSure(false)}>Keep it</button>
            <button type="button" className="btn btn-danger btn-sm" disabled={busy} aria-label={`Remove the ${title} ${what}`} onClick={() => void run(() => deleteKey(name), () => "Removed.")}>{busy ? "Removing…" : "Remove"}</button>
          </div>
        ) : editable && !open && (
          <div className="key-acts">
            {now.source ? <IconButton icon="pen" label={`Change the ${title} ${what}`} onClick={() => { setTold(null); setOpen(true); }} />
              : <button type="button" className="btn btn-sm" aria-label={`Add the ${title} ${what}`} onClick={() => { setTold(null); setOpen(true); }}>Add</button>}
            {(now.source === "settings" || now.source === "browser") && <IconButton icon="trash" danger label={`Remove the ${title} ${what}`} disabled={busy} onClick={() => { setTold(null); setSure(true); }} />}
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
      <p id={`${id}-told`} className={told?.wrong ? "problem small" : told ? "ok-text small" : "small"} role={told?.wrong ? "alert" : "status"}>{told?.text}</p>
    </li>
  );
}
