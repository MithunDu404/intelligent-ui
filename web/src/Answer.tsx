import { useEffect, useRef, useState, type ReactNode } from "react";
import { Markdown } from "voice-agent/react";
import { sizeOf } from "./attach.ts";
import { changesBetween, sharedScale, totalsOf } from "./edit-spec.ts";
import { adviceFor, langOf, type Entry, type Item, type Stage } from "./entries.ts";
import { Figure, type FigureActions } from "./Figure.tsx";
import { COMPONENT_META } from "./icons.tsx";
import type { AnySpec } from "./spec-text.ts";
import { validateSpec } from "./validate.ts";

const LONG_QUESTION = 160;
const SLOW_MS = 10_000;

/** Closes bold text that is still arriving, so its marks never show. */
export function closed(text: string): string {
  const open = (t: string) => t.split("**").length % 2 === 0;
  if (!open(text)) return text;
  const trimmed = text.replace(/\*+$/, "");
  return open(trimmed) ? `${trimmed}**` : trimmed;
}

export function Waiting({ status }: { status: string }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => { const t = setTimeout(() => setSlow(true), SLOW_MS); return () => clearTimeout(t); }, []);
  return <span className="quiet">{status}…{slow && " This is taking longer than usual."}</span>;
}

interface Doing { onRetry?: () => void; onEdit?: () => void; onChoose?: (choice: string) => void; onReword?: () => void }

/** The question and what was said. `said` is the follow-up whose words are showing, when one changed the visual. */
function Words({ entry, said, old, pager, onRetry, onEdit, onChoose, onReword, inert }: Doing & { entry: Entry; said: Entry; old?: boolean; pager?: ReactNode; inert?: boolean }) {
  const question = entry.topic ?? entry.question;
  const follow = said !== entry ? said.question : entry.topic ? entry.question : "";
  const long = question.length > LONG_QUESTION;
  const head = useRef<HTMLHeadingElement>(null);
  const [whole, setWhole] = useState(false);
  const [cut, setCut] = useState(false);
  const [peek, setPeek] = useState(false);   // the file is open
  const [copied, setCopied] = useState("");
  useEffect(() => {
    const el = head.current!;
    if (!long || whole) return;
    const ro = new ResizeObserver(() => setCut(el.scrollHeight > el.clientHeight + 4));
    ro.observe(el);
    return () => ro.disconnect();
  }, [long, whole]);
  const advice = said.error && adviceFor(said.error);

  async function copy() {
    try { await navigator.clipboard.writeText(said.text.replace(/\*\*/g, "")); setCopied("Copied"); }
    catch (e) { setCopied(`Couldn't copy: ${(e as Error).message}`); }
    setTimeout(() => setCopied(""), 2500);
  }

  return (
    <div className="words" inert={inert}>
      <h1 ref={head} lang={langOf(question)} className={long ? (whole ? "long" : "long clamped") : undefined}>{question}</h1>
      {(cut || whole) && <button type="button" className="link show-all" aria-expanded={whole} onClick={() => setWhole(!whole)}>{whole ? "Show less" : "Show all"}</button>}
      {(follow || said.about || entry.file) && (
        <p className="follow">{entry.file && <button type="button" className="link" aria-expanded={peek} onClick={() => setPeek(!peek)}>With {entry.file.name}, {sizeOf(entry.file)}</button>}{said.about && <span>About {said.about}</span>}{follow && <span>Then you {said.spoken ? "said" : "wrote"}: <span lang={langOf(follow)}>{follow}</span></span>}</p>
      )}
      {peek && entry.file && <pre className="file" tabIndex={0} aria-label={entry.file.name}>{entry.file.text}</pre>}
      <div key={said.order} className="reply" lang={langOf(said.text)}>
        {said.text && <Markdown text={said.pending ? closed(said.text) : said.text} />}
        {old && <p className="quiet small">This was written before the numbers below changed. {onReword && <button type="button" className="link" onClick={onReword}>Write it again</button>}</p>}
        {said.pending && !said.text && <p><Waiting status={said.status} /></p>}
        {said.choices && !said.pending && onChoose && (
          <div className="choices" role="group" aria-label="Answers">
            {said.choices.map((c) => <button key={c} type="button" className="btn" lang={langOf(c)} onClick={() => onChoose(c)}>{c}</button>)}
            <span className="quiet small">or type your own</span>
          </div>
        )}
        {said.note && <p>{said.note}</p>}
        {said.stopped && <p className="quiet small">Stopped.</p>}
        {said.error && <div role="alert"><p className="problem">{said.error}</p>{advice && <p>{advice}</p>}</div>}
        {(said.error || said.note || (said.stopped && !said.text)) && onRetry
          && <button type="button" className="btn" onClick={onRetry}>Try again</button>}
      </div>
      {(!said.pending || pager) && (
        <div className="word-actions">
          {said.text && !said.pending && !said.choices && <button type="button" className="link" onClick={() => void copy()} aria-live="polite">{copied || "Copy answer"}</button>}
          {onEdit && !said.pending && <button type="button" className="link" onClick={onEdit}>Edit question</button>}
          {pager}
        </div>
      )}
    </div>
  );
}

/** A second visual next to the first, and the words saying what it is. */
export interface Beside { item: Item; from: string; same?: boolean }
/** What can be done with a visual, by its id. */
export type ActionsFor = (item: Item) => Omit<FigureActions, "onBig"> & { picked?: string[]; said?: Set<number> };

const specOf = (item: Item): AnySpec | null => { const v = validateSpec(item.spec); return v.ok ? v.spec : null; };

/** One answer on the page: the question, what the agent said, and the visual. `beside` is a second visual to compare it with. */
export function Answer({ entry, said = entry, old, visuals, carried, removed = [], from, pager, big, beside, actions, onBig, onPutBack, ...doing }: Stage & Doing & {
  said?: Entry; old?: boolean; pager?: ReactNode; big?: boolean; beside?: Beside; actions: ActionsFor; onBig?: (big: boolean) => void; onPutBack?: (id: string) => void;
  /** The question a carried visual was made for. */
  from?: string;
}) {
  const last = visuals.at(-1);
  const own = carried ? undefined : last;
  const kind = (COMPONENT_META[own?.component ?? ""]?.label ?? "Visual").toLowerCase();
  const pair = beside && last && !last.streaming ? beside : undefined;
  const [a, b] = pair ? [specOf(last!), specOf(pair.item)] : [null, null];
  const scale = a && b ? sharedScale(a, b, pair!.same) : null;
  const facts = !a || !b ? "" : pair!.same ? changesBetween(b, a) : totalsOf(a, b);
  const shown = pair ? [last!] : visuals;
  return (
    <article className="answer">
      <Words key={entry.order} entry={entry} said={said} old={old} pager={pager} inert={big} {...doing} />
      <p className="sr-only" role="status">
        {!said.pending && said.text.replace(/[*_`#]/g, "")} {own && !own.failed && `${own.streaming ? "Drawing" : "Ready"}: ${kind}`}
      </p>
      <div className={pair ? "visuals visuals-pair" : "visuals"} hidden={carried && !!entry.error}>
        {carried && from && !pair && <p className="quiet small carried">From your earlier question: <span lang={langOf(from)}>{from}</span></p>}
        {shown.map((it) => <Figure key={it.id} item={it} scale={scale} onBig={onBig} {...actions(it)} />)}
        {pair && (
          <div className="beside">
            <Figure key={pair.item.id} item={pair.item} scale={scale} onBig={onBig} {...actions(pair.item)} />
            <p className="quiet small">{facts && `${facts}. `}{scale ? "Both charts use one scale. " : ""}<span lang={langOf(pair.from)}>{pair.from}</span></p>
          </div>
        )}
        {onPutBack && !pair && removed.map((it) => (
          <p key={it.id} className="quiet small">You removed {(it.spec as { title?: string } | undefined)?.title ?? "the visual"}. <button type="button" id={`removed-${it.id}`} className="link" onClick={() => onPutBack(it.id)}>Put it back</button></p>
        ))}
      </div>
    </article>
  );
}
