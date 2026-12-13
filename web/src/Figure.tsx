import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Origin } from "./agent.ts";
import { checkNumbers, doubtful, type Checked } from "./check-numbers.ts";
import { DataEditor } from "./DataEditor.tsx";
import { canEdit, progressOf, type Change } from "./edit-spec.ts";
import { langOf, type Item } from "./entries.ts";
import { COMPONENT_META } from "./icons.tsx";
import { Menu } from "./Menu.tsx";
import { keepFocus } from "./keep-focus.ts";
import { carry, labelsIn, openFrom, type Labels } from "./motion.ts";
import { PickContext, type Sort } from "./pick.ts";
import { copyImage, download, saveImage } from "./save-image.ts";
import { Skeleton } from "./Skeleton.tsx";
import { chartAsTable, copyText, csvText, otherChart, sortRows, type AnySpec } from "./spec-text.ts";
import { useTheme } from "./theme.ts";
import { validateSpec } from "./validate.ts";
import { VisualCard } from "./VisualCard.tsx";

const ORIGIN_TEXT: Record<Origin, string> = {
  user: "From your message",
  memory: "From the AI's memory, not checked",
  both: "From your message and the AI's memory, not checked",
  estimate: "The AI's estimate. Check it before you use it",
  sample: "Sample data",
};

/** Where the numbers came from. For anything said to be the user's, the app counts them itself. */
export function sourceText(origin: Origin, checked: Checked | null, typed = false): string {
  if (origin === "sample") return ORIGIN_TEXT.sample;
  if (origin === "memory" || origin === "estimate") return `${ORIGIN_TEXT[origin]}${typed ? ", apart from what you changed" : ""}`;
  if (!checked) return ORIGIN_TEXT[origin];
  const { total, missing: { size }, worked } = checked;
  if (!size && worked) return `${total - worked} numbers came from you, and ${worked} ${worked === 1 ? "is" : "are"} worked out from them`;
  if (!size) return total === 1 ? "The number came from you" : `All ${total} numbers came from you`;
  if (size === total) return total === 1 ? "The number didn't come from you. Check it" : `None of the ${total} numbers came from you. Check them`;
  return `${size} of ${total} numbers didn't come from you`;
}

type View = "own" | "other" | "table";
const NONE: string[] = [];

export interface FigureActions {
  onRemove: () => void; onRedraw: () => void; onBig?: (big: boolean) => void;
  /** Picks or drops a part. */
  onPick?: (name: string, range?: boolean) => void;
  onStep?: (at: number) => void;
  onEdited?: (spec: AnySpec) => void;
  /** While its data is being edited, nothing else may change it. */
  onEditing?: (editing: boolean) => void;
  onChange?: (kind: Change) => void;
  onCompare?: () => void;
  onCompareBefore?: () => void;
  /** Set on the second of two visuals being compared. */
  onStopCompare?: () => void;
  /** Leaves full screen for the text box. */
  onAsk?: () => void;
  /** What can be done with the picked parts, for full screen, where the rest of the page is hidden. */
  pickBar?: ReactNode;
  /** Parts picked in the visual next to this one. */
  linked?: string[];
}

/** The frame every visual sits in: its title, the visual, where it came from and what can be done with it. */
export function Figure({ item, picked = NONE, said, scale, onRemove, onRedraw, onBig, onPick, onStep, onEdited, onEditing, onChange, onCompare, onCompareBefore, onStopCompare, onAsk, pickBar, linked }: FigureActions & {
  item: Item; picked?: string[]; said?: Set<number>; scale?: [number, number] | null;
}) {
  const titleId = `figure-${item.id}`;
  const box = useRef<HTMLElement>(null);
  const theme = useTheme();
  const [view, setView] = useState<View>("own");
  const [told, setTold] = useState({ copy: "", save: "" });
  const [unshown, setUnshown] = useState(false);
  const [big, setBig] = useState(false);
  const [editing, setEditing] = useState(false);
  const [doubting, setDoubting] = useState(false);
  const [sort, setSort] = useState<Sort | null>(null);
  const quiet = useRef(0);
  const live = useRef<"data" | "view" | undefined>(undefined);
  if (item.streaming) live.current = "data";
  const body = useRef<HTMLDivElement>(null);
  const before = useRef<Labels | null>(null);   // set while a chart turns into a table, or back
  function show(v: View) {
    if (v === view) return;
    if ((v === "table") !== (view === "table")) before.current = labelsIn(body.current!);
    live.current = "view";
    setView(v);
  }
  useLayoutEffect(() => {
    const was = before.current;
    before.current = null;
    if (was) queueMicrotask(() => { if (body.current) carry(body.current, was); });   // once the new one has been measured and drawn
  }, [view]);
  const onFail = useCallback(() => setUnshown(true), []);
  useEffect(() => { setUnshown(false); setView("own"); setEditing(false); setDoubting(false); setSort(null); }, [item.streaming, item.at, item.versions?.length]);
  useEffect(() => { if (!editing) return; live.current = undefined; onEditing?.(true); return () => onEditing?.(false); }, [editing]);   // eslint-disable-line react-hooks/exhaustive-deps

  const name = (COMPONENT_META[item.component ?? ""]?.label ?? "Visual").toLowerCase();
  const drawing = `Drawing ${/^[aeiou]/.test(name) ? "an" : "a"} ${name}`;
  const { title, unit } = (item.spec ?? {}) as { title?: string; unit?: string | null };
  const valid = useMemo(() => (item.spec === undefined ? null : validateSpec(item.spec)), [item.spec]);
  const spec = valid?.ok ? valid.spec : null;
  const chart = spec && (spec.component === "bar_chart" || spec.component === "line_chart") ? spec : null;
  const other = useMemo(() => (chart && !item.streaming ? otherChart(chart) : null), [chart, item.streaming]);
  const complete = !!spec || (item.component === "widget" && typeof (item.spec as { html?: unknown } | undefined)?.html === "string");
  const broken = item.failed ?? (item.streaming ? "" : unshown ? `the ${name} could not be shown` : item.stale || !complete ? "part of it didn't arrive" : "");
  const usable = !item.streaming && complete && !unshown;
  const shown = useMemo(() => (view === "table" && chart ? chartAsTable(chart) : view === "other" && other ? other : item.spec), [view, chart, other, item.spec]);
  const named = (c: { component: string }) => (c.component === "bar_chart" ? "Bars" : "Lines");
  const views: [View, string][] = !chart ? [] : other
    ? (chart.component === "bar_chart" ? [["own", "Bars"], ["other", named(other)], ["table", "Table"]] : [["other", named(other)], ["own", "Lines"], ["table", "Table"]])
    : [["own", "Chart"], ["table", "Table"]];

  const checked = useMemo(() => {
    if (!spec || !said || item.streaming || item.req.origin === "sample") return null;
    return checkNumbers(spec, new Set([...said, ...(item.typed ?? [])]));
  }, [spec, said, item.streaming, item.req.origin, item.typed]);
  const source = sourceText(item.req.origin, checked, !!item.typed?.length);
  const someMissing = !!checked && (item.req.origin === "user" || item.req.origin === "both") && checked.missing.size > 0 && checked.missing.size < checked.total;
  const marking = doubting && someMissing;
  const versions = item.versions;
  const at = item.at ?? 0;
  const [low, high] = scale ?? [];
  const picking = useMemo(() => ({
    id: item.id, live: live.current, picked, marked: linked?.length ? linked : item.marked ?? NONE, toggle: usable ? onPick : undefined, doubt: marking ? checked.missing : undefined,
    doubtful: marking && spec ? doubtful(spec, checked.missing) : NONE, sort, onSort: setSort,
    scale: low === undefined || high === undefined ? null : [low, high] as [number, number],
  }), [picked, linked, item.marked, usable, onPick, marking, checked, spec, sort, low, high, item.id, live.current]);   // eslint-disable-line react-hooks/exhaustive-deps

  function tell(which: "copy" | "save", text: string) {
    setTold({ copy: "", save: "", [which]: text });
    clearTimeout(quiet.current);
    quiet.current = window.setTimeout(() => setTold({ copy: "", save: "" }), 2500);
  }
  useEffect(() => () => clearTimeout(quiet.current), []);

  /** What Copy and Save as CSV take: the data, in the order it is being shown in. */
  function asShown(): AnySpec {
    const own = item.spec as AnySpec;
    const table = own.component === "table" ? own : chart && view === "table" ? chartAsTable(chart, String) : null;
    if (!sort || !table) return own;
    const numeric = table.rows.every((r) => !r[sort.column] || /\d/.test(r[sort.column]));
    return { ...table, rows: sortRows(table.rows, sort.column, numeric, sort.down).map((i) => table.rows[i]) };
  }
  async function copy() {
    try { await navigator.clipboard.writeText(copyText(asShown())); tell("copy", "Copied"); }
    catch (e) { tell("copy", `Couldn't copy: ${(e as Error).message}`); }
  }
  async function picture(use: typeof saveImage, done: string) {
    const svg = box.current!.querySelector<SVGSVGElement>(".figure-body svg")!;
    try { await use(svg, { title: title || name, unit, source: broken ? "Incomplete: the drawing stopped early" : source, theme }); tell("save", done); }
    catch (e) { tell("save", `That didn't work: ${(e as Error).message}`); }
  }
  const save = () => picture(saveImage, "Saved");

  const saveCsv = () => download(new Blob([csvText(asShown())], { type: "text/csv" }), title || name, "csv");

  const tellBig = useRef(onBig);
  tellBig.current = onBig;
  // A popover goes above the page without moving in the document, so a widget or map keeps its state.
  useEffect(() => {
    const el = box.current!;
    if (!big) return;
    const from = el.getBoundingClientRect();
    el.setAttribute("popover", "auto");
    el.showPopover();
    openFrom(el, from);
    tellBig.current?.(true);
    const closed = (e: Event) => { if ((e as ToggleEvent).newState === "closed") setBig(false); };
    el.addEventListener("toggle", closed);
    return () => {
      el.removeEventListener("toggle", closed);
      el.removeAttribute("popover");
      tellBig.current?.(false);
      keepFocus(titleId);
    };
  }, [big, titleId]);

  const canSave = usable && view !== "table" && (chart || item.component === "diagram");
  const canCsv = !!spec && ["bar_chart", "line_chart", "table", "map"].includes(spec.component);
  const best = spec?.component === "bar_chart" && spec.bars.some((b, i) => i > 0 && b.value > spec.bars[i - 1].value);
  const editable = usable && item.changing === undefined && onEdited && spec && canEdit(spec);

  return (
    <section ref={box} className={`figure figure-${shown && view !== "own" ? (shown as AnySpec).component : item.component ?? "any"}${big ? " figure-big" : ""}`}
      aria-labelledby={titleId} aria-busy={item.streaming || item.changing !== undefined}>
      <header className="figure-head">
        <div>
          <h3 id={titleId} tabIndex={-1} lang={title ? langOf(title) : undefined} className={title ? undefined : "sr-only"}>
            {title || name}{title && unit && <span className="unit">{unit}</span>}
          </h3>
          {item.req.assumed && <p className="figure-note"><span>Assumed: <span lang={langOf(item.req.assumed)}>{item.req.assumed}</span></span></p>}
          {versions && onStep && (
            <p className="figure-note">
              <span role="status">{versions[at].what}. Version {at + 1} of {versions.length}</span>
              <button type="button" className="link" aria-disabled={at === 0 || item.changing !== undefined} title="Undo (Ctrl+Z)" onClick={() => { if (at > 0 && item.changing === undefined) onStep(at - 1); }}>Undo</button>
              <button type="button" className="link" aria-disabled={at === versions.length - 1 || item.changing !== undefined} title="Redo (Ctrl+Shift+Z)" onClick={() => { if (at < versions.length - 1 && item.changing === undefined) onStep(at + 1); }}>Redo</button>
            </p>
          )}
        </div>
        {views.length > 0 && !editing && (
          <div className="switch" role="group" aria-label="Show as">
            {views.map(([v, label]) => <button key={v} type="button" aria-pressed={view === v} onClick={() => show(v)}>{label}</button>)}
          </div>
        )}
      </header>
      <PickContext value={picking}>
        <div ref={body} className="figure-body">
          {editing && editable ? <DataEditor id={item.id} spec={spec} onCancel={() => { setEditing(false); keepFocus(titleId); }} onSave={(next) => { setEditing(false); onEdited(next); keepFocus(titleId); }} />
            : item.spec !== undefined && (complete || item.streaming)
              ? <VisualCard spec={shown} streaming={item.streaming} onFail={onFail} />
              : item.streaming && <Skeleton component={item.component} label={drawing} />}
        </div>
      </PickContext>
      {big && pickBar}
      {!editing && <footer className="figure-foot">
        {item.streaming ? <span>{drawing}{progressOf(item.spec)}</span>
          : item.changing !== undefined ? <span role="status">Changing it. This version stays until the new one is ready</span>
          : broken ? (
            <span className="problem">{broken === "Stopped" ? "Stopped early. " : `This didn't work: ${broken}. `}
              <button type="button" className="link" onClick={onRedraw}>Draw again</button></span>
          ) : (
            <span>{marking ? (chart && view !== "table" ? "The outlined ones didn't come from you" : "The dotted ones didn't come from you") : source}{someMissing && <>.{" "}
              <button type="button" className="link" aria-pressed={marking} onClick={() => setDoubting(!marking)}>{marking ? "Done" : "Show them"}</button></>}</span>
          )}
        <span className="figure-actions">
          {big && picked.length > 0 && onAsk && <button type="button" className="link" onClick={() => { setBig(false); onAsk(); }}>Ask about {picked.length > 1 ? "them" : "it"}</button>}
          {usable && <button type="button" className="link" onClick={() => void copy()} aria-live="polite">{told.copy || "Copy"}</button>}
          {editable && !big && <button type="button" className="link" onClick={() => setEditing(true)}>Edit data</button>}
          {usable && onCompare && !big && <button type="button" className="link" onClick={onCompare}>Compare</button>}
          {told.save && <span role="status">{told.save}</span>}
          {big ? <>
            {canSave && <button type="button" className="link" onClick={() => void save()}>Save image</button>}
            <button type="button" className="link" onClick={() => setBig(false)}>Close</button>
          </> : onStopCompare ? <button type="button" className="link" onClick={onStopCompare}>Stop comparing</button> : usable ? (
            <Menu label="More">
              <button type="button" onClick={() => setBig(true)}>Full screen</button>
              {best && onChange && item.changing === undefined && <button type="button" onClick={() => onChange("largest_first")}>Largest first</button>}
              {onCompareBefore && <button type="button" onClick={onCompareBefore}>Compare with before</button>}
              {canSave && <button type="button" onClick={() => void picture(copyImage, "Picture copied")}>Copy image</button>}
              {canSave && <button type="button" onClick={() => void save()}>Save image</button>}
              {canCsv && <button type="button" onClick={saveCsv}>Save as CSV</button>}
              <button type="button" onClick={onRemove}>Remove</button>
            </Menu>
          ) : <button type="button" className="link" onClick={onRemove}>Remove</button>}
        </span>
      </footer>}
    </section>
  );
}
