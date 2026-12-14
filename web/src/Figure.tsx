import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Origin } from "./agent.ts";
import { checkNumbers, doubtful, type Checked } from "./check-numbers.ts";
import { DataEditor } from "./DataEditor.tsx";
import { canEdit, progressOf, type Change } from "./edit-spec.ts";
import { langOf, type Item } from "./entries.ts";
import { isChart, type Chart } from "./kinds.ts";
import { COMPONENT_META } from "./icons.tsx";
import { Menu } from "./Menu.tsx";
import { keepFocus } from "./keep-focus.ts";
import { carry, labelsIn, openFrom, type Labels } from "./motion.ts";
import { PickContext, type Sort } from "./pick.ts";
import { copyImage, download, saveImage } from "./save-image.ts";
import { Skeleton } from "./Skeleton.tsx";
import { chartAsTable, copyText, csvText, isNumericColumn, otherChart, sortRows, type AnySpec } from "./spec-text.ts";
import { useTheme } from "./theme.ts";
import { validateSpec } from "./validate.ts";
import { VisualCard } from "./VisualCard.tsx";

const ORIGIN_TEXT: Record<Origin, string> = {
  user: "From your message",
  memory: "From the AI's memory, not checked",
  both: "From your message and the AI's memory, not checked",
  estimate: "The AI's estimate. Check it before you use it",
  apps: "From your connected apps",
  sample: "Sample data",
};

/** Where the numbers came from. For anything said to be the user's, the app counts them itself. */
export function sourceText(origin: Origin, checked: Checked | null, typed = false): string {
  if (origin === "sample") return ORIGIN_TEXT.sample;
  if (origin === "memory" || origin === "estimate" || origin === "apps") return `${ORIGIN_TEXT[origin]}${typed ? ", apart from what you changed" : ""}`;
  if (!checked) return ORIGIN_TEXT[origin];
  const { total, missing: { size }, worked } = checked;
  if (!size && worked) return `${total - worked} numbers came from you, and ${worked} ${worked === 1 ? "is" : "are"} worked out from them`;
  if (!size) return total === 1 ? "The number came from you" : `All ${total} numbers came from you`;
  if (size === total) return total === 1 ? "The AI filled in the number. Check it" : `The AI filled in all ${total} numbers. Check them`;
  return `The AI filled in ${size} of the ${total} numbers`;
}

/** Photos, videos and recordings are found by name, so nobody has looked whether they fit. */
const foundText = (spec: AnySpec | null) => (spec?.component === "molecule" && spec.found?.page ? `The structure is from ${spec.found.structure ? "the Protein Data Bank" : "PubChem"}, found by name` : !spec || !("found" in spec) || !spec.found || !("files" in spec.found) ? null
  : spec.component === "photos" ? "Free photos, found by name. The captions are the AI's" : `Found ${spec.found.files[0]?.youtube ? "on YouTube " : ""}by name. The words are the AI's`);

type View = "own" | "other" | "table";
const LOOKS: Record<string, string> = { lines: "Lines", area: "Area", stacked_area: "Area", bars: "Bars", stacked_bars: "Stacked", bar_chart: "Bars", pie_chart: "Pie", funnel: "Funnel", treemap: "Treemap" };
const viewName = (c: Chart) => LOOKS[c.component === "line_chart" ? c.look ?? "lines" : c.component];
/** Bars and lines turn into one another by themselves. Between any other two forms, the names and numbers travel. */
const familyOf = (s: AnySpec) => (s.component === "line_chart" ? "bar_chart" : s.component);
const NONE: string[] = [];
/** Besides charts, what can be saved as an image. */
const PICTURES = new Set(["diagram", "timeline", "plot", "geometry", "drawing", "animation", "network", "scene3d", "globe", "molecule", "score", "sound"]);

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
  onSettings?: () => void;
  /** What can be done with the picked parts, for full screen, where the rest of the page is hidden. */
  pickBar?: ReactNode;
  /** Parts picked in the visual next to this one. */
  linked?: string[];
}

/** What Copy and Save as CSV take: the data, in the order it is being shown in. */
export function shownSpec(spec: AnySpec | null, raw: AnySpec, view: View, sort: Sort | null): AnySpec {
  const own = spec ?? raw;
  const chart = spec && isChart(spec) ? spec : null;
  const table = own.component === "table" ? own : chart && view === "table" ? chartAsTable(chart, String) : null;
  if (!sort || !table) return own;
  return { ...table, rows: sortRows(table.rows, sort.column, isNumericColumn(table.rows, sort.column), sort.down).map((i) => table.rows[i]) };
}

/** The frame every visual sits in: its title, the visual, where it came from and what can be done with it. */
export function Figure({ item, picked = NONE, said, scale, onRemove, onRedraw, onBig, onPick, onStep, onEdited, onEditing, onChange, onCompare, onCompareBefore, onStopCompare, onAsk, onSettings, pickBar, linked }: FigureActions & {
  item: Item; picked?: string[]; said?: Set<number>; scale?: number[] | null;
}) {
  const titleId = `figure-${item.id}`;
  const box = useRef<HTMLElement>(null);
  const theme = useTheme();
  const [view, setView] = useState<View>("own");
  const [told, setTold] = useState({ copy: "", save: "" });
  const version = `${item.at}/${item.versions?.length}/${item.streaming}`;
  const versionNow = useRef(version);
  versionNow.current = version;
  const [problem, setProblem] = useState({ version, why: "" });
  const unshown = problem.version === version ? problem.why : "";   // why it could not be drawn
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
    if (familyOf(formOf(v)) !== familyOf(formOf(view))) before.current = labelsIn(body.current!);
    live.current = "view";
    setProblem({ version, why: "" });
    setView(v);
  }
  useLayoutEffect(() => {
    const was = before.current;
    before.current = null;
    if (was) queueMicrotask(() => { if (body.current) carry(body.current, was); });   // once the new one has been measured and drawn
  }, [view]);
  const kind = useRef("");
  const onFail = useCallback((why?: string) => setProblem({ version: versionNow.current, why: why ?? `the ${kind.current} could not be shown` }), []);
  useEffect(() => { setView("own"); setEditing(false); setDoubting(false); setSort(null); }, [item.streaming, item.at, item.versions?.length]);
  useEffect(() => { if (!editing) return; live.current = undefined; onEditing?.(true); return () => onEditing?.(false); }, [editing]);   // eslint-disable-line react-hooks/exhaustive-deps

  const name = (COMPONENT_META[item.component ?? ""]?.label ?? "Visual").toLowerCase().replace("3d", "3D");
  kind.current = name;
  const drawing = name === "drawing" ? "Drawing" : `Drawing ${/^[aeiou]/.test(name) ? "an" : "a"} ${name}`;
  const { title, unit } = (item.spec ?? {}) as { title?: string; unit?: string | null };
  const valid = useMemo(() => (item.spec === undefined ? null : validateSpec(item.spec)), [item.spec]);
  const spec = valid?.ok ? valid.spec : null;
  const chart = spec && isChart(spec) ? spec : null;
  const other = useMemo(() => (chart && !item.streaming ? otherChart(chart) : null), [chart, item.streaming]);
  const complete = !!spec || (item.component === "widget" && typeof (item.spec as { html?: unknown } | undefined)?.html === "string");
  const broken = item.failed ?? (item.streaming ? "" : unshown || (item.stale || !complete ? "part of it didn't arrive" : spec?.component === "map" && spec.route && !spec.found ? "the way was never looked up" : ""));
  const usable = !item.streaming && complete && !unshown;
  const formOf = (v: View) => (v === "table" && chart ? chartAsTable(chart) : v === "other" && other ? other : spec ?? item.spec) as AnySpec;
  const shown = useMemo(() => formOf(view), [view, chart, other, item.spec]);   // eslint-disable-line react-hooks/exhaustive-deps
  const views: [View, string][] = !chart || chart.component === "gauge" ? [] : !other ? [["own", chart.component === "timeline" ? "Timeline" : "Chart"], ["table", "Table"]]
    : [...([["own", viewName(chart)], ["other", viewName(other)]] as [View, string][]).sort((a, b) => Number(b[1] === "Bars") - Number(a[1] === "Bars")), ["table", "Table"]];

  const checked = useMemo(() => {
    if (!spec || !said || item.streaming || item.req.origin === "sample") return null;
    return checkNumbers(spec, new Set([...said, ...(item.typed ?? [])]));
  }, [spec, said, item.streaming, item.req.origin, item.typed]);
  const source = spec?.component === "map" && spec.found?.km ? "Places and road from OpenStreetMap" : foundText(spec) ?? sourceText(item.req.origin, checked, !!item.typed?.length);
  const someMissing = !!checked && (item.req.origin === "user" || item.req.origin === "both") && checked.missing.size > 0 && checked.missing.size < checked.total;
  const marking = doubting && someMissing;
  const versions = item.versions;
  const at = item.at ?? 0;
  const ends = scale?.join() ?? "";
  const picking = useMemo(() => ({
    id: item.id, live: live.current, big, picked, marked: linked?.length ? linked : marking && spec?.component === "globe" ? doubtful(spec, checked.missing) : item.marked ?? NONE, toggle: usable ? onPick : undefined, doubt: marking ? checked.missing : undefined,
    doubtful: marking && spec ? doubtful(spec, checked.missing) : NONE, sort, onSort: setSort,
    scale: ends ? ends.split(",").map(Number) : null,
  }), [picked, linked, item.marked, usable, onPick, marking, checked, spec, sort, ends, big, item.id, live.current]);   // eslint-disable-line react-hooks/exhaustive-deps

  function tell(which: "copy" | "save", text: string) {
    setTold({ copy: "", save: "", [which]: text });
    clearTimeout(quiet.current);
    quiet.current = window.setTimeout(() => setTold({ copy: "", save: "" }), 2500);
  }
  useEffect(() => () => clearTimeout(quiet.current), []);

  const asShown = () => shownSpec(spec, item.spec as AnySpec, view, sort);
  async function copy() {
    try { await navigator.clipboard.writeText(copyText(asShown())); tell("copy", "Copied"); }
    catch (e) { tell("copy", `Couldn't copy: ${(e as Error).message}`); }
  }
  async function picture(use: typeof saveImage, done: string) {
    const svg = box.current!.querySelector<SVGSVGElement>(".figure-body svg.picture, .figure-body > :not(:has(svg.picture)) svg");
    if (!svg) return tell("save", "It is still being drawn. Try again in a moment");
    try { await use(svg, { title: title || name, unit: spec?.component === "plot" ? spec.curves.map((c) => c.label ?? c.formula).join(", ") : unit, source: broken ? "Incomplete: the drawing stopped early" : source, theme }); tell("save", done); }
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

  const canSave = usable && view !== "table" && (chart || PICTURES.has(item.component ?? ""));
  const canCsv = !!chart || spec?.component === "table" || spec?.component === "map" || spec?.component === "network" || spec?.component === "globe";
  const best = spec?.component === "bar_chart" && spec.bars.some((b, i) => i > 0 && b.value > spec.bars[i - 1].value);
  const editable = usable && item.changing === undefined && onEdited && spec && spec.component !== "math" && canEdit(spec);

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
              ? <VisualCard spec={shown} component={item.component} streaming={item.streaming} onFail={onFail} />
              : item.streaming && <Skeleton component={item.component} label={drawing} />}
        </div>
      </PickContext>
      {big && pickBar}
      {!editing && <footer className="figure-foot">
        {item.streaming ? <span>{drawing}{progressOf(item.spec)}</span>
          : item.changing !== undefined ? <span role="status">Changing it. This version stays until the new one is ready</span>
          : broken ? (
            <span className="problem">{broken === "Stopped" ? "Stopped early. " : `This didn't work: ${broken}. `}
              <button type="button" className="link" onClick={onRedraw}>Draw again</button>{onSettings && /Settings/.test(broken) && <> <button type="button" className="link" onClick={onSettings}>Open Settings</button></>}</span>
          ) : (
            <span>{marking ? (chart && view !== "table" ? "The AI filled in the outlined ones" : "The AI filled in the dotted ones") : source}{someMissing && <>.{" "}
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
