import { useEffect, useId, useRef, useState } from "react";
import {
  addConnector, changeConnector, checkConnector, getConnectors, removeConnector, signIn, tokensOf,
  type Connector, type ConnectorList, type Mode,
} from "./connectors.ts";
import { langOf } from "./entries.ts";
import { Icon, IconButton, Tile } from "./icons.tsx";
import { Choice, Menu } from "./Menu.tsx";
import { Notice } from "./Notice.tsx";

const MODES: [Mode, string][] = [["free", "Runs at once"], ["ask", "Asks first"], ["off", "Off"]];
const MODE_OPTIONS = MODES.map(([value, label]) => <option key={value} value={value}>{label}</option>);
const MANY_TOKENS = 4000;
const SIGN_IN_LOOK_MS = 2000;
const MANY_TOOLS = 8;

/** The apps the agent can use. Any app with an MCP server at a web address can be added. */
export function Connectors({ list, onList }: { list: ConnectorList | null; onList: (l: ConnectorList) => void }) {
  const [adding, setAdding] = useState(false);
  const [shown, setShown] = useState<string | null>(null);
  const [problem, setProblem] = useState("");
  const connectors = list?.connectors ?? [];
  const signing = connectors.some((c) => c.signing_in);

  function load() {
    setProblem("");
    getConnectors().then(onList).catch((e) => setProblem(`The connectors couldn't be read (${(e as Error).message}).`));
  }
  useEffect(load, []);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!signing) return;
    const t = setInterval(() => { getConnectors().then((l) => { setProblem(""); onList(l); }).catch((e) => setProblem((e as Error).message)); }, SIGN_IN_LOOK_MS);
    return () => clearInterval(t);
  }, [signing]);   // eslint-disable-line react-hooks/exhaustive-deps

  return (
        <section className="connectors">
          {!connectors.length && <p className="muted small">Let the AI use your apps. Any app with an MCP server works.</p>}
          {problem && <Notice actions={<button type="button" className="btn" onClick={load}>Try again</button>}>{problem}</Notice>}
          {!list && !problem && <p className="muted small" aria-busy="true">Loading…</p>}
          {list && !list.allowed && <Notice tone="warn" compact>Connectors only work on the computer running the server.</Notice>}
          {connectors.length > 0 && (
            <ul className="keys-list">
              {connectors.map((c) => <Row key={c.id} c={c} onList={onList} open={shown === c.id} onOpen={(on) => setShown(on ? c.id : null)} />)}
            </ul>
          )}
          {list?.allowed && (adding || !connectors.length
            ? <Add onCancel={connectors.length ? () => setAdding(false) : undefined} onAdded={(l) => { onList(l); setAdding(false); setShown(l.id); }} />
            : <button type="button" className="btn" onClick={() => setAdding(true)}><Icon name="plus" size={16} /> Add a connector</button>)}
        </section>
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
    try { onAdded(await addConnector({ ...it, url: it.url.trim() })); }
    catch (e) { setProblem((e as Error).message); setBusy(false); }
  }
  return (
    <form className="connector-form" onSubmit={(e) => { e.preventDefault(); void add(); }}>
      <label htmlFor={`${id}-name`}>Name</label>
      <input type="text" {...field("name")} autoFocus maxLength={40} placeholder="Expenses" />
      <label htmlFor={`${id}-url`}>Address of its MCP server</label>
      <input type="text" inputMode="url" {...field("url")} placeholder="https://example.com/mcp" aria-describedby={problem ? `${id}-told` : undefined} />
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
  const [change, setChange] = useState<{ on?: boolean; tools?: Record<string, Mode> }>({});   // shown while it is being saved
  const [asking, setAsking] = useState<"key" | "name" | "remove" | null>(null);
  const [name, setName] = useState(c.name);
  const [find, setFind] = useState("");
  const [key, setKey] = useState("");
  const [checked, setChecked] = useState(false);
  const checkedTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const moreRef = useRef<HTMLDivElement>(null);
  const id = useId();
  useEffect(() => () => clearTimeout(checkedTimer.current), []);

  function ask(what: "key" | "name" | "remove") {
    setProblem("");
    if (what === "name") setName(c.name);
    if (what === "key") setKey("");
    setAsking(what);
  }
  async function run(what: string, job: () => Promise<ConnectorList>) {
    clearTimeout(checkedTimer.current); setChecked(false);
    setBusy(what); setProblem("");
    try {
      onList(await job()); setAsking(null); setKey("");
      if (what === "check") {
        setChecked(true);
        checkedTimer.current = setTimeout(() => setChecked(false), 3000);
      }
    }
    catch (e) { setProblem((e as Error).message); }
    finally { setBusy(""); setChange({}); }
  }
  function save(to: typeof change) {
    setChange(to);
    void run("change", () => changeConnector(c.id, to));
  }
  const modeOf = (t: Connector["tools"][number]) => change.tools?.[t.name] ?? t.mode;
  async function enter() {
    const tab = window.open("about:blank", "_blank");   // a browser opens a tab only right at the click
    if (tab) {
      tab.opener = null;
      tab.document.title = "Opening sign-in…";
      const p = tab.document.createElement("p");
      p.textContent = "Opening sign-in…";
      p.style.cssText = "font:15px system-ui,sans-serif;padding:24px";
      tab.document.body.replaceChildren(p);
    }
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
  const listed = c.tools.filter((t) => !wanted || `${t.name} ${t.title} ${t.about}`.toLowerCase().includes(wanted));
  const same = listed.length && listed.every((t) => modeOf(t) === modeOf(listed[0])) ? modeOf(listed[0]) : "";
  const used = c.tools.filter((t) => t.mode !== "off").length;
  const tokens = tokensOf(c);
  const told = (asking ? "" : problem) || (c.signing_in ? "" : c.problem);

  return (
    <li aria-busy={!!busy}>
      <div className="key-row">
        <Tile icon="plug" />
        <div>
          <b lang={langOf(c.name)}>{c.name}</b>
          {told ? <p className="small problem" role={problem ? "alert" : undefined}>{told}</p>
            : <p className="small muted">{c.signing_in ? "Finish signing in, in the other tab." : !c.on ? "Off" : used === c.tools.length ? count(used, "tool") : `${used} of ${count(c.tools.length, "tool")}`}</p>}
        </div>
        <div className="key-acts">
          {c.must_sign_in && !c.has_key && <button type="button" className="btn btn-sm" disabled={!!busy} onClick={() => void enter()}>{c.signing_in ? "Open it again" : "Sign in"}</button>}
          <label className="toggle"><input type="checkbox" role="switch" checked={change.on ?? c.on} disabled={!!busy} aria-label={`Use ${c.name}`} onChange={(e) => save({ on: e.target.checked })} /></label>
          <IconButton icon="right" className="chevron" label={`${open ? "Close" : "Manage"} ${c.name}`} aria-expanded={open} aria-controls={`${id}-more`} onClick={() => onOpen(!open)} />
        </div>
      </div>
      {open && (
        <div id={`${id}-more`} className="connector-more">
          <div ref={moreRef} className="connector-at"><span className={checked && !c.problem ? "small ok-text" : "small muted connector-url"}>{busy === "check" ? "Checking…" : checked && !c.problem ? <><Icon name="check" size={14} />Checked, it works</> : c.url}</span>
            <Menu label={`More for ${c.name}`} about={c.name}>
              <Choice icon="retry" disabled={!!busy} onClick={() => void run("check", () => checkConnector(c.id))}>Check again</Choice>
              <Choice icon="key" disabled={!!busy} onClick={() => ask("key")}>{c.has_key ? "Change key" : "Add key"}</Choice>
              {c.signed_in && <Choice icon="close" danger disabled={!!busy} onClick={() => void run("signout", () => changeConnector(c.id, { sign_out: true }))}>Sign out</Choice>}
              <Choice icon="pen" disabled={!!busy} onClick={() => ask("name")}>Rename</Choice>
              <Choice icon="trash" danger disabled={!!busy} onClick={() => ask("remove")}>Remove</Choice>
            </Menu></div>
          {c.tools.length > 1 && (
            <div className="model-tools">
              {c.tools.length > MANY_TOOLS && (
                <label className="search"><Icon name="search" size={16} /><span className="sr-only">Search the tools of {c.name}</span>
                  <input type="search" placeholder="Search" value={find} onChange={(e) => setFind(e.target.value)} /></label>
              )}
              <span className="select"><select aria-label={wanted ? "All that were found" : "All tools"} value={same} disabled={!!busy || !listed.length}
                onChange={(e) => { const mode = e.target.value as Mode; save({ tools: Object.fromEntries(listed.map((t) => [t.name, mode])) }); }}>
                {!same && <option value="" disabled>{wanted ? "Set these" : "Set all"}</option>}
                {MODE_OPTIONS}
              </select></span>
            </div>
          )}
          {c.tools.length > 0 && !listed.length && <p className="muted small">Nothing matches.</p>}
          {listed.length > 0 && (
            <ul className="app-tools" aria-label={`What ${c.name} can do`}>
              {listed.map((t) => (
                <li key={t.name}>
                  <div><span className="tool-head"><span>{t.title}</span><span className={`tool-kind${t.reads ? "" : " tool-kind-write"}`}>{t.reads ? "Reads" : "Changes"}</span></span>{t.about && <p className="small muted" title={t.about}>{t.about}</p>}</div>
                  <span className="select"><select aria-label={t.title} value={modeOf(t)} disabled={!!busy} onChange={(e) => save({ tools: { [t.name]: e.target.value as Mode } })}>
                    {MODE_OPTIONS}
                  </select></span>
                </li>
              ))}
            </ul>
          )}
          {tokens > MANY_TOKENS && <p className="muted small">These tools add about {tokens.toLocaleString("en")} tokens to every question here. Switch off what you don't need.</p>}
          {asking === "name" && (
            <form className="key-form" onSubmit={(e) => { e.preventDefault(); void run("name", () => changeConnector(c.id, { name })); }}>
              <label htmlFor={`${id}-name`} className="small">Its new name</label>
              <div className="custom-row">
                <input id={`${id}-name`} type="text" autoFocus autoComplete="off" maxLength={40} value={name} disabled={!!busy} onChange={(e) => { setName(e.target.value); setProblem(""); }} />
                <button type="submit" className="btn btn-sm" disabled={!!busy || !name.trim()}>Save</button>
                <button type="button" className="btn btn-ghost btn-sm" disabled={!!busy} onClick={() => { setAsking(null); setProblem(""); }}>Cancel</button>
              </div>
              {problem && <Notice compact>{problem}</Notice>}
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
              {problem && <Notice compact>{problem}</Notice>}
            </form>
          )}
          {asking === "remove" && (
            <div className="key-form confirm-danger" role="alert">
              <p className="connector-acts"><span>Remove {c.name}, with its key and sign-in?</span>
                <button type="button" className="btn btn-sm" autoFocus onClick={() => { setAsking(null); setProblem(""); moreRef.current?.querySelector<HTMLButtonElement>("button")?.focus(); }}>Keep it</button>
                <button type="button" className="btn btn-danger btn-sm" disabled={!!busy} onClick={() => void run("remove", () => removeConnector(c.id))}>Remove</button></p>
              {problem && <Notice compact>{problem}</Notice>}
            </div>
          )}
        </div>
      )}
    </li>
  );
}
