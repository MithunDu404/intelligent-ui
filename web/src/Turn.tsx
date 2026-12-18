import { Fragment, memo, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Markdown } from "voice-agent/react";
import { sizeOf } from "./attach.ts";
import type { Ask } from "./channels.ts";
import { CodeBlock, splitCode } from "./CodeBlock.tsx";
import { copyWords } from "./copy.ts";
import { changesBetween, sharedScale, totalsOf, type Change } from "./edit-spec.ts";
import { adviceFor, langOf, pieces, type Did, type Entry, type Item } from "./entries.ts";
import { Figure } from "./Figure.tsx";
import { Notice, reasonOf } from "./Notice.tsx";
import { COMPONENT_META, Icon, IconButton } from "./icons.tsx";
import type { AnySpec } from "./spec-text.ts";
import { Ripple } from "./Ripple.tsx";
import { useInk } from "./use-ink.ts";
import { useSaid } from "./use-said.ts";
import { validateSpec } from "./validate.ts";

const SLOW_MS = 10_000;

/** Closes bold text that is still arriving, so its marks never show. */
export function closed(text: string): string {
  const open = (t: string) => t.replace(/```[^]*?(```|$)/g, "").split("**").length % 2 === 0;   // not the stars in code
  if (!open(text)) return text;
  const trimmed = text.replace(/\*+$/, "");
  return open(trimmed) ? `${trimmed}**` : trimmed;
}

function Waiting({ status }: { status: string }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => { const t = setTimeout(() => setSlow(true), SLOW_MS); return () => clearTimeout(t); }, []);
  return <p className="waiting quiet"><Ripple /><span className={status === "Thinking" && !slow ? "sr-only" : undefined}>{status}…{slow && " This is taking longer than usual."}</span></p>;
}

function Words({ text, arriving, stay, inert, on }: { text: string; arriving: boolean; stay: string; inert: boolean; on?: ReturnType<typeof useSaid>["on"] }) {
  const shown = arriving ? closed(text) : text;
  const el = useInk<HTMLDivElement>(shown, arriving);
  return <div ref={el} data-stay={stay} className="words" inert={inert} lang={langOf(text)} {...(!arriving && on)}>
    {splitCode(shown).map((p, i) => (typeof p === "string" ? <Markdown key={i} text={p} /> : <CodeBlock key={i} code={p.code} mark={p.mark} />))}
  </div>;
}

/** A second visual next to the first, and the words saying what it is. `same` is an earlier version of the first. */
export interface Beside { to: string; item: Item; from: string; same?: boolean }

/** What can be done with a reply and its visuals. These never change between renders, so a long conversation stays quick. */
export interface Doing {
  edit: (entry: Entry) => void; retry: (entry: Entry) => void; choose: (choice: string) => void; reword: (item: Item) => void;
  goTo: (order: number, focus?: string) => void; putBack: (id: string) => void; big: (id: string, on: boolean) => void;
  toggler: (id: string) => (name: string, range?: boolean) => void; editing: (id: string, on: boolean) => void;
  change: (id: string, kind: Change) => void; step: (id: string, at: number) => void; edited: (item: Item, spec: AnySpec) => void;
  remove: (id: string) => void; redraw: (item: Item) => void; compare: (id: string, before?: boolean) => void; stopCompare: () => void; askAbout: () => void; settings: (page?: "keys" | "models") => void;
  confirm: (yes: boolean, channel?: string) => void | Promise<void>;
}

export interface TurnProps {
  entry: Entry; visuals: Item[];
  /** Visuals that were in this reply and have moved to a later one, with its order. */
  moved: Item[]; movedTo: number[];
  removed: Item[];
  /** The numbers below changed after these words were written. */
  old?: boolean;
  newest?: boolean; working?: boolean;
  /** Asked since this chat was opened: it gets the window to itself. */
  fresh?: boolean;
  /** The id of a visual that fills the screen. */
  big?: string;
  beside?: Beside;
  picked?: string[]; pickedIn?: string; linked?: string[]; pickBar?: ReactNode;
  said: Set<number>; otherSaid?: Set<number>; canCompare?: boolean;
  /** What waits for a yes in this reply. */
  asks?: Ask[];
  act: Doing;
}

const FEW_STEPS = 2;
/** What the agent looked up and did in connected apps. */
const DID_ICON = { done: "check", failed: "alert", dropped: "minus", waiting: "minus", running: "minus" } as const;
function InApps({ did, stay }: { did: (Did & { key: string })[]; stay: string }) {
  const list = (
    <ul className="did">
      {did.map((d) => (
        <li key={d.key} className={d.state === "failed" ? "did-failed" : d.state === "done" ? "did-done" : undefined}>
          <Icon name={DID_ICON[d.state]} size={14} /><span>{d.state === "failed" && <span className="sr-only">Failed: </span>}{d.state === "waiting" ? `Not done, not answered: ${d.what.replace(/\?$/, "")}` : d.what}{d.got && <span className="did-got" lang={langOf(d.got)}>{d.got}</span>}</span>
        </li>
      ))}
    </ul>
  );
  // Open at first when something didn't happen; after that it stays as the user left it.
  const [open] = useState(() => did.some((d) => d.state !== "done"));
  return did.length <= FEW_STEPS ? <div data-stay={stay}>{list}</div>
    : <details data-stay={stay} className="did-all" open={open || undefined}><summary>{did.length} steps</summary>{list}</details>;
}

/** Everything the tools would be given, before they do something that needs a yes. One yes does all of it. */
function AskFirst({ ask: { actions, channel }, act }: { ask: Ask; act: Doing }) {
  const [sent, setSent] = useState<boolean | null>(null);
  const answer = (yes: boolean) => { setSent(yes); void Promise.resolve(act.confirm(yes, channel)).finally(() => setSent(null)); };
  const destructive = actions.some(({ title }) => /\b(delete|remove|drop|wipe|clear|destroy)\b/i.test(title));
  return (
    <div className={`did-ask${destructive ? " did-ask-danger" : ""}`} role="group" aria-label="Your yes is needed" aria-busy={sent !== null}
      onKeyDown={(e) => { if (e.key === "Escape" && sent === null) { e.stopPropagation(); answer(false); } }}>
      {actions.map(({ step, title, details }) => <Fragment key={step}>
        <p className="did-ask-head"><Icon name={destructive ? "alert" : "plug"} size={16} /><span>{title}</span></p>
        {details.length > 0 && <ul>{details.map((line, i) => <li key={i}>{line}</li>)}</ul>}
      </Fragment>)}
      <p className="did-acts"><button type="button" className={`btn ${destructive ? "btn-danger" : "btn-primary"} btn-sm`} disabled={sent !== null} onClick={() => answer(true)}>{sent === true ? "Doing it…" : actions.length > 1 ? `Yes, do all ${actions.length}` : "Yes, do it"}</button>
        <button type="button" className="btn btn-sm" disabled={sent !== null} aria-keyshortcuts="Escape" onClick={() => answer(false)}>No</button></p>
    </div>
  );
}

const TOLD_MS = 2500;
const COPIED = "Copied";
/** Copies words, and for a moment says whether that worked. */
function useCopy(text: string): { told: string; run: () => Promise<void> } {
  const [told, setTold] = useState("");
  useEffect(() => {
    if (!told) return;
    const t = setTimeout(() => setTold(""), TOLD_MS);
    return () => clearTimeout(t);
  }, [told]);
  return { told, run: async () => {
    try { await copyWords(text); setTold(COPIED); }
    catch (e) { setTold(`Couldn't copy: ${(e as Error).message}`); }
  } };
}

function CopyButton({ text }: { text: string }) {
  const { told, run } = useCopy(text);
  return <><IconButton icon={told === COPIED ? "check" : "copy"} className={told === COPIED ? "icon-ok" : undefined} label="Copy" size={17} onClick={() => void run()} />
    <span role="status" className={told === COPIED ? "sr-only" : "small"}>{told}</span></>;
}

const specOf = (item: Item): AnySpec | null => { const v = validateSpec(item.spec); return v.ok ? v.spec : null; };
const kindOf = (item: Item) => COMPONENT_META[item.component ?? ""]?.label ?? "Visual";
const titleOf = (item: Item) => (item.spec as { title?: string } | undefined)?.title;

function Question({ entry, act, inert, canEdit, onOpen }: { entry: Entry; act: Doing; inert?: boolean; canEdit: boolean; onOpen: () => void }) {
  const box = useRef<HTMLHeadingElement>(null);
  const [whole, setWhole] = useState(false);
  const [cut, setCut] = useState(false);
  const asked = entry.at ? new Date(entry.at).toLocaleString("en", { dateStyle: "medium", timeStyle: "short" }) : undefined;
  const [peek, setPeek] = useState(false);   // the file is open
  useEffect(() => {
    const el = box.current!;
    if (whole) return;
    const ro = new ResizeObserver(() => setCut(el.scrollHeight > el.clientHeight + parseFloat(getComputedStyle(el).lineHeight) / 2));
    ro.observe(el);
    return () => ro.disconnect();
  }, [whole]);
  return (
    <div className="ask" inert={inert}>
      {(entry.file || entry.about) && (
        <p className="ask-with">{entry.file && <button type="button" className="link" aria-expanded={peek} title={sizeOf(entry.file)} onClick={() => setPeek(!peek)}><Icon name="clip" size={14} /><span>{entry.file.name}</span></button>}
          {entry.about && <span>About {entry.about}</span>}</p>
      )}
      {peek && entry.file && <pre className="file" tabIndex={0} aria-label={entry.file.name}>{entry.file.text}</pre>}
      <div className="ask-row">
        <div className="bubble" title={asked} onClick={(e) => { if (!(e.target as HTMLElement).closest("button") && !getSelection()?.toString()) onOpen(); }}>
          <h2 ref={box} lang={langOf(entry.question)} className={whole ? undefined : "clamped"}><span className="sr-only">You: </span>{entry.question}</h2>
          {(cut || whole) && <button type="button" className="link small" aria-expanded={whole} onClick={() => setWhole(!whole)}>{whole ? "Show less" : "Show all"}</button>}
        </div>
        {canEdit && <div className="turn-acts ask-acts">{asked && <span className="ask-time">{asked}</span>}<CopyButton text={entry.question} /><IconButton icon="pen" label="Edit" size={17} onClick={() => act.edit(entry)} /></div>}
      </div>
    </div>
  );
}

/** One message and the reply to it: words and visuals in the order they were written. */
export const TurnView = memo(function TurnView({ entry, visuals, moved, movedTo, removed, old, newest, working, fresh, big, beside, picked, pickedIn, linked, pickBar, said, otherSaid, canCompare, asks, act }: TurnProps) {
  const [open, setOpen] = useState(false);   // a finger has no hover, so a tap on the question shows what can be done
  const advice = entry.error && adviceFor(entry.error);
  const parts = pieces(entry.text, visuals);
  const nth = (i: number) => parts.slice(0, i).filter((p) => typeof p === "string").length;
  const last = visuals.at(-1);
  const steps = [...(entry.did ?? []).map((d) => ({ ...d, key: `${d.step}`, channel: undefined as string | undefined })), ...(entry.work ?? []).flatMap((w) => w.did.map((d) => ({ ...d, key: `${w.id}-${d.step}`, channel: w.channel })))];
  const did = steps.filter((d) => d.state !== "running" && !asks?.some((a) => a.channel === d.channel && a.actions.some((x) => x.step === d.step)));
  const later = entry.pending ? undefined : steps.find((d) => d.state === "running");   // a channel goes on after a yes
  const inChannel = entry.pending ? steps.find((d) => d.channel && d.state === "running") : undefined;   // what Main waits for
  const idle = newest && !working;
  const failed = entry.error || entry.note || (entry.stopped && !entry.text);
  const toChange = old && last && !last.streaming && last.changing === undefined ? last : undefined;

  const linkable = useMemo(() => (old || beside ? [] : visuals.flatMap((item) => { const spec = item.streaming ? null : specOf(item); return spec ? [{ id: item.id, spec }] : []; })), [visuals, old, beside]);
  const pointed = useSaid(linkable);

  const figure = (item: Item, scale: number[] | null = null) => (
    <div key={item.id} data-stay={`figure-${item.id}`} className="figure-box" inert={!!big && big !== item.id}>
      <Figure item={item} scale={scale} said={said} picked={pickedIn === item.id ? picked : undefined} linked={pickedIn === item.id ? undefined : pointed.said?.item === item.id ? [pointed.said.part] : linked}
        pickBar={pickedIn === item.id ? pickBar : undefined} onBig={(on) => act.big(item.id, on)}
        onPick={act.toggler(item.id)} onEditing={(on) => act.editing(item.id, on)} onChange={(c) => act.change(item.id, c)}
        onStep={(at) => act.step(item.id, at)} onEdited={(spec) => act.edited(item, spec)}
        onRemove={() => act.remove(item.id)} onRedraw={() => act.redraw(item)} onAsk={act.askAbout} onSettings={act.settings}
        onCompare={canCompare ? () => act.compare(item.id) : undefined} onCompareBefore={item.at ? () => act.compare(item.id, true) : undefined} />
    </div>
  );
  function pair(item: Item, { item: other, from, same }: Beside) {
    const [a, b] = [specOf(item), specOf(other)];
    const scale = a && b ? sharedScale(a, b, same) : null;
    const facts = !a || !b ? "" : same ? changesBetween(b, a) : totalsOf(a, b);
    return (
      <div key={item.id} className="pair">
        {figure(item, scale)}
        <div data-stay={`figure-${other.id}`} className="figure-box" inert={!!big && big !== other.id}>
          <Figure item={other} scale={scale} said={same ? said : otherSaid} picked={pickedIn === other.id ? picked : undefined} linked={pickedIn === other.id ? undefined : linked}
            pickBar={pickedIn === other.id ? pickBar : undefined} onBig={(on) => act.big(other.id, on)} onAsk={act.askAbout} onStopCompare={act.stopCompare}
            onRemove={act.stopCompare} onRedraw={() => {}}
            {...(!same && {
              onPick: act.toggler(other.id), onEditing: (on: boolean) => act.editing(other.id, on), onStep: (at: number) => act.step(other.id, at), onEdited: (spec: AnySpec) => act.edited(other, spec),
            })} />
        </div>
        <p className="quiet small">{facts && `${facts}. `}{scale ? "Both charts use one scale. " : ""}<span lang={langOf(from)}>{from}</span></p>
      </div>
    );
  }

  return (
    <article id={`turn-${entry.order}`} data-stay={`turn-${entry.order}`} className={`turn${fresh && newest ? " turn-fresh" : ""}${beside ? " turn-wide" : ""}${open ? " turn-open" : ""}`}>
      <Question entry={entry} act={act} inert={!!big} canEdit={!entry.pending} onOpen={() => setOpen(!open)} />
      <div className="reply">
        {did.length > 0 && <InApps did={did} stay={`did-${entry.order}`} />}
        {parts.map((p, i) => (typeof p !== "string"
          ? (beside?.to === p.id && !p.streaming ? pair(p, beside) : figure(p))
          : <Words key={`words-${nth(i)}`} text={p} arriving={entry.pending && i === parts.length - 1} stay={`words-${entry.order}-${nth(i)}`} inert={!!big} on={pointed.on} />))}
        {entry.pending && (entry.status !== "Thinking" || !parts.length) && <Waiting key={entry.order} status={inChannel?.what ?? entry.status} />}
        {asks?.map((a) => <AskFirst key={`${a.channel}-${a.actions[0].step}`} ask={a} act={act} />)}
        {entry.work?.map((w) => w.said && (w.failed
          ? <Notice key={`said-${w.id}`} compact stay={`said-${entry.order}-${w.id}`}
              actions={/\bkey\b/i.test(w.said) && <button type="button" className="btn" onClick={() => act.settings("keys")}>Open Settings</button>}>{w.said}</Notice>
          : <Words key={`said-${w.id}`} text={w.said} arriving={false} stay={`said-${entry.order}-${w.id}`} inert={!!big} />))}
        {later && <Waiting status={later.what} />}
        {moved.map((it, i) => (
          <p key={it.id} data-stay={`away-${entry.order}-${it.id}`} className="away">
            <button type="button" className="away-go" aria-label={`${titleOf(it) ?? kindOf(it)} is further ${movedTo[i] > entry.order ? "down" : "up"} now. Go to it`} onClick={() => act.goTo(movedTo[i], `figure-${it.id}`)}>
              <Icon name={movedTo[i] > entry.order ? "down" : "send"} size={14} /><span lang={langOf(titleOf(it) ?? "")}>{titleOf(it) ?? kindOf(it)}</span></button></p>
        ))}
        {removed.map((it) => (
          <p key={it.id} data-stay={`removed-${it.id}`} className="quiet small away"><span lang={langOf(titleOf(it) ?? "")}>{titleOf(it) ?? kindOf(it)}</span> removed. <button type="button" id={`removed-${it.id}`} className="link" onClick={() => act.putBack(it.id)}>Undo</button></p>
        ))}
        {toChange && !working && <p className="away"><button type="button" className="away-go" title="The words were written before the numbers changed" onClick={() => act.reword(toChange)}><Icon name="retry" size={14} /><span>Update the words</span></button></p>}
        {entry.choices && !entry.pending && idle && (
          <div className="choices" role="group" aria-label="Answers">
            {entry.choices.map((c) => <button key={c} type="button" className="btn" lang={langOf(c)} onClick={() => act.choose(c)}>{c}</button>)}
          </div>
        )}
        {entry.note && <p>{entry.note}</p>}
        {entry.stopped && <p className="quiet small">Stopped.</p>}
        {entry.error && (
          <Notice title={entry.direct ? "Couldn't make this visual" : "Couldn't answer"} stay={`error-${entry.order}`}
            actions={<>
              {advice && /Settings/.test(advice) && <button type="button" className="btn" onClick={() => act.settings(/cheaper model/.test(advice) ? "models" : "keys")}>Open Settings</button>}
              {idle && <button type="button" className="btn btn-primary" onClick={() => act.retry(entry)}>Try again</button>}
            </>}>
            <p>{reasonOf(entry.error)}</p>{advice && <p>{advice}</p>}
          </Notice>
        )}
        {failed && !entry.error && idle && <button type="button" className="btn" onClick={() => act.retry(entry)}>Try again</button>}
        {!entry.pending && !failed && !entry.choices && (entry.text || idle) && (
          <div data-stay={`acts-${entry.order}`} className="turn-acts" inert={!!big}>
            {entry.text && <CopyButton text={[entry.text, ...(entry.work ?? []).flatMap((w) => w.said ?? [])].filter(Boolean).join("\n\n").replace(/\*\*/g, "")} />}
            {idle && <IconButton icon="retry" label="Answer again" size={17} onClick={() => act.retry(entry)} />}
          </div>
        )}
      </div>
      {newest && <>
        <p className="sr-only" role="status">{!entry.pending && [entry.text, ...(entry.work ?? []).flatMap((w) => (w.said && !w.failed ? [w.said] : []))].join("\n\n").replace(/[*_`#]/g, "")}</p>
        <p className="sr-only" role="status">{entry.pending ? `${entry.status}…` : entry.stopped ? "Stopped." : entry.note ?? ""} {last && !last.failed && `${last.streaming ? "Drawing" : "Ready"}: ${kindOf(last).toLowerCase()}`}</p>
      </>}
    </article>
  );
}, unchanged);

const alike = (a: unknown, b: unknown) => Object.is(a, b) || (Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((x, i) => Object.is(x, b[i])));
const eachAlike = (a: object, b: object) => { const keys = new Set([...Object.keys(a), ...Object.keys(b)]); return [...keys].every((k) => alike(a[k as never], b[k as never])); };
/** Entries are made afresh on every render, so they are compared by what is in them. */
export function unchanged(a: TurnProps, b: TurnProps): boolean {
  const { entry: { did: d1, work: w1, ...e1 }, asks: a1, beside: b1, ...x } = a;
  const { entry: { did: d2, work: w2, ...e2 }, asks: a2, beside: b2, ...y } = b;
  return eachAlike(e1, e2) && JSON.stringify([d1, w1, a1]) === JSON.stringify([d2, w2, a2]) && (b1 === b2 || (!!b1 && !!b2 && eachAlike(b1, b2))) && eachAlike(x, y);
}
