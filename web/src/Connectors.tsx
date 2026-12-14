import { useEffect, useId, useState } from "react";
import {
  addConnector, changeConnector, checkConnector, getConnectors, removeConnector, signIn, tokensOf,
  type Connector, type ConnectorList, type Mode,
} from "./connectors.ts";
import { langOf } from "./entries.ts";
import { Icon } from "./icons.tsx";
import { useDialog } from "./use-dialog.ts";

const MODES: [Mode, string][] = [["free", "Runs at once"], ["ask", "Asks first"], ["off", "Off"]];
const MANY_TOKENS = 4000;
const SIGN_IN_LOOK_MS = 2000;
const MANY_TOOLS = 8;

/** The apps the agent can use. Any app with an MCP server at a web address can be added. */
export function Connectors({ open, onClose, list, onList }: { open: boolean; onClose: () => void; list: ConnectorList | null; onList: (l: ConnectorList) => void }) {
  const dialog = useDialog(open, onClose);
  const titleId = useId();
  const [adding, setAdding] = useState(false);
  const [shown, setShown] = useState<string | null>(null);
  const [problem, setProblem] = useState("");
  const connectors = list?.connectors ?? [];
  const signing = connectors.some((c) => c.signing_in);

  function load() {
    setProblem("");
    getConnectors().then(onList).catch((e) => setProblem(`The connectors couldn't be read (${(e as Error).message}).`));
  }
  useEffect(() => { if (open) load(); }, [open]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!signing) return;
    const t = setInterval(() => { getConnectors().then(onList).catch((e) => setProblem((e as Error).message)); }, SIGN_IN_LOOK_MS);
    return () => clearInterval(t);
  }, [signing]);   // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <dialog {...dialog} className="settings" aria-labelledby={titleId} onClose={onClose}>
      <div className="settings-inner">
        <header className="settings-head">
          <h2 id={titleId}>Connectors</h2>
          <button type="button" className="icon-btn" aria-label="Close connectors" onClick={onClose}><Icon name="close" /></button>
        </header>
        <section className="connectors">
          <p className="muted">Connect any app that has an MCP server. It gets its own channel, and Main can give that channel work.</p>
          {problem && <p className="problem" role="alert">{problem} <button type="button" className="link" onClick={load}>Try again</button></p>}
          {!list && !problem && <p className="muted small" aria-busy="true">Loading…</p>}
          {list && !list.allowed && <div className="notice notice-warn" role="status"><Icon name="alert" /><span>Connectors only work on the computer running the server, since they reach your own apps.</span></div>}
          {connectors.length > 0 && (
            <ul className="keys-list">
              {connectors.map((c) => <Row key={c.id} c={c} onList={onList} open={shown === c.id} onOpen={(on) => setShown(on ? c.id : null)} />)}
            </ul>
          )}
          {list?.allowed && (adding || !connectors.length
            ? <Add onCancel={connectors.length ? () => setAdding(false) : undefined} onAdded={(l) => { onList(l); setAdding(false); setShown(l.id); }} />
            : <button type="button" className="btn" onClick={() => setAdding(true)}><Icon name="plus" size={16} /> Add a connector</button>)}
          <p className="muted small">Keys and sign-ins stay on this computer, outside Git. What a tool finds goes to your conversation model, so it can answer.</p>
        </section>
      </div>
    </dialog>
  );
}

function Add({ onCancel, onAdded }: { onCancel?: () => void; onAdded: (l: ConnectorList & { id: string }) => void }) {
  const [it, setIt] = useState({ name: "", url: "", key: "", header: "" });
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const id = useId();
  const field = (name: keyof typeof it) => ({ id: `${id}-${name}`, value: it[name], disabled: busy, autoComplete: "off", spellCheck: false,
    onChange: (e: { target: { value: string } }) => { setIt({ ...it, [name]: e.target.value }); setProblem(""); } });
  async function add() {
    setBusy(true); setProblem("");
    try { onAdded(await addConnector(it)); }
    catch (e) { setProblem((e as Error).message); setBusy(false); }
  }
  return (
    <form className="connector-form" onSubmit={(e) => { e.preventDefault(); void add(); }}>
      <label htmlFor={`${id}-name`}>Name</label>
      <input type="text" {...field("name")} autoFocus maxLength={40} placeholder="Expenses" />
      <label htmlFor={`${id}-url`}>Address of its MCP server</label>
      <input type="url" inputMode="url" {...field("url")} placeholder="https://example.com/mcp" aria-describedby={`${id}-told`} />
      <label htmlFor={`${id}-key`}>Key <span className="muted">(if it needs one)</span></label>
      <input type="password" {...field("key")} data-1p-ignore data-lpignore="true" placeholder="Leave empty for a sign-in, or for none" />
      <details>
        <summary className="small muted">The key goes in another header</summary>
        <label htmlFor={`${id}-header`}>Header name</label>
        <input type="text" {...field("header")} placeholder="Authorization" />
      </details>
      {problem && <p id={`${id}-told`} className="problem small" role="alert">{problem}</p>}
      <p className="connector-acts">
        <button type="submit" className="btn btn-primary btn-sm" disabled={busy || !it.name.trim() || !it.url.trim()}>{busy ? "Connecting…" : "Connect"}</button>
        {onCancel && <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={onCancel}>Cancel</button>}
      </p>
    </form>
  );
}

const count = (n: number, what: string) => `${n} ${what}${n === 1 ? "" : "s"}`;

function Row({ c, onList, open, onOpen }: { c: Connector; onList: (l: ConnectorList) => void; open: boolean; onOpen: (on: boolean) => void }) {
  const [busy, setBusy] = useState("");
  const [problem, setProblem] = useState("");
  const [asking, setAsking] = useState<"key" | "name" | "remove" | null>(null);
  const [name, setName] = useState(c.name);
  const [find, setFind] = useState("");
  const [key, setKey] = useState("");
  const id = useId();

  async function run(what: string, job: () => Promise<ConnectorList>) {
    setBusy(what); setProblem("");
    try { onList(await job()); setAsking(null); setKey(""); }
    catch (e) { setProblem((e as Error).message); }
    finally { setBusy(""); }
  }
  async function enter() {
    const tab = window.open("about:blank", "_blank");   // a browser opens a tab only right at the click
    if (tab) tab.opener = null;
    await run("sign", async () => {
      try {
        const { page } = await signIn(c.id);
        if (page && !tab) throw new Error("Your browser blocked the sign-in page. Allow pop-ups for this page and try again.");
        if (page) tab!.location.href = page;
        else tab?.close();
      } catch (e) { tab?.close(); throw e; }
      return getConnectors();
    });
  }
  const wanted = find.trim().toLowerCase();
  const listed = c.tools.filter((t) => !wanted || `${t.title} ${t.about}`.toLowerCase().includes(wanted));
  const same = listed.length && listed.every((t) => t.mode === listed[0].mode) ? listed[0].mode : "";
  const used = c.tools.filter((t) => t.mode !== "off").length;
  const tokens = tokensOf(c);
  const told = problem || (c.signing_in ? "" : c.problem);

  return (
    <li aria-busy={!!busy}>
      <div className="key-row">
        <div>
          <b lang={langOf(c.name)}>{c.name}</b>
          <p className="small muted connector-url">{c.url}</p>
          {told ? <p className="small problem" role={problem ? "alert" : undefined}>{told}</p>
            : <p className="small muted">{c.signing_in ? "Finish signing in, in the other tab." : !c.on ? "Switched off" : used === c.tools.length ? count(used, "tool") : `${used} of ${count(c.tools.length, "tool")}`}</p>}
        </div>
        <div className="key-acts">
          {c.must_sign_in && !c.has_key && <button type="button" className="btn btn-sm" disabled={!!busy} onClick={() => void enter()}>{c.signing_in ? "Open it again" : "Sign in"}</button>}
          <button type="button" className="link" aria-expanded={open} aria-controls={`${id}-more`} aria-label={`${open ? "Close" : "Manage"} ${c.name}`} onClick={() => onOpen(!open)}>{open ? "Close" : "Manage"}</button>
          <label className="check"><input type="checkbox" checked={c.on} disabled={!!busy} aria-label={`Use ${c.name}`} onChange={(e) => { const on = e.target.checked; void run("on", () => changeConnector(c.id, { on })); }} />On</label>
        </div>
      </div>
      {open && (
        <div id={`${id}-more`} className="connector-more">
          {c.tools.length > MANY_TOOLS && (
            <div className="model-tools">
              <label className="search"><Icon name="search" size={16} /><span className="sr-only">Search the tools of {c.name}</span>
                <input type="search" placeholder="Search" value={find} onChange={(e) => setFind(e.target.value)} /></label>
              <span className="select"><select aria-label={wanted ? "All that were found" : "All tools"} value={same} disabled={!!busy || !listed.length}
                onChange={(e) => { const mode = e.target.value as Mode; void run("tool", () => changeConnector(c.id, { tools: Object.fromEntries(listed.map((t) => [t.name, mode])) })); }}>
                {!same && <option value="" disabled>{wanted ? "Set these" : "Set all"}</option>}
                {MODES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select></span>
            </div>
          )}
          {c.tools.length > 0 && !listed.length && <p className="muted small">Nothing matches.</p>}
          {listed.length > 0 && (
            <ul className="app-tools" aria-label={`What ${c.name} can do`}>
              {listed.map((t) => (
                <li key={t.name}>
                  <div><span>{t.title}</span>{t.about && <p className="small muted" title={t.about}>{t.about}</p>}</div>
                  <span className="select"><select aria-label={t.title} value={t.mode} disabled={!!busy} onChange={(e) => { const mode = e.target.value as Mode; void run("tool", () => changeConnector(c.id, { tools: { [t.name]: mode } })); }}>
                    {MODES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                  </select></span>
                </li>
              ))}
            </ul>
          )}
          {tokens > MANY_TOKENS && <p className="muted small">These tools add about {tokens.toLocaleString("en")} tokens to every question in this channel. Switch off the ones you don't need to make answers cheaper and quicker.</p>}
          {asking === "name" && (
            <form className="key-form" onSubmit={(e) => { e.preventDefault(); void run("name", () => changeConnector(c.id, { name })); }}>
              <label htmlFor={`${id}-name`} className="small">Its new name</label>
              <div className="custom-row">
                <input id={`${id}-name`} type="text" autoFocus autoComplete="off" maxLength={40} value={name} disabled={!!busy} onChange={(e) => { setName(e.target.value); setProblem(""); }} />
                <button type="submit" className="btn btn-sm" disabled={!!busy || !name.trim()}>Save</button>
                <button type="button" className="btn btn-ghost btn-sm" disabled={!!busy} onClick={() => { setAsking(null); setProblem(""); }}>Cancel</button>
              </div>
            </form>
          )}
          {asking === "key" && (
            <form className="key-form" onSubmit={(e) => { e.preventDefault(); void run("key", () => changeConnector(c.id, { key })); }}>
              <label htmlFor={`${id}-key`} className="small">Paste the new key for {c.name}.</label>
              <div className="custom-row">
                <input id={`${id}-key`} type="password" autoFocus autoComplete="off" spellCheck={false} data-1p-ignore data-lpignore="true" value={key} disabled={!!busy} onChange={(e) => { setKey(e.target.value); setProblem(""); }} />
                <button type="submit" className="btn btn-sm" disabled={!!busy || !key.trim()}>{busy === "key" ? "Checking…" : "Save key"}</button>
                <button type="button" className="btn btn-ghost btn-sm" disabled={!!busy} onClick={() => { setAsking(null); setKey(""); setProblem(""); }}>Cancel</button>
              </div>
            </form>
          )}
          {asking === "remove"
            ? <p className="connector-acts" role="alert"><span>Remove {c.name}, with its key and sign-in?</span>
                <button type="button" className="btn btn-sm" autoFocus onClick={() => setAsking(null)}>Keep it</button>
                <button type="button" className="btn btn-primary btn-sm" disabled={!!busy} onClick={() => void run("remove", () => removeConnector(c.id))}>Remove</button></p>
            : asking === null && <p className="connector-acts">
                <button type="button" className="link" disabled={!!busy} onClick={() => void run("check", () => checkConnector(c.id))}>{busy === "check" ? "Checking…" : "Check again"}</button>
                <button type="button" className="link" disabled={!!busy} onClick={() => setAsking("key")}>{c.has_key ? "Change key" : "Add key"}</button>
                <button type="button" className="link" disabled={!!busy} onClick={() => { setName(c.name); setAsking("name"); }}>Rename</button>
                <button type="button" className="link" disabled={!!busy} onClick={() => setAsking("remove")}>Remove</button></p>}
        </div>
      )}
    </li>
  );
}
