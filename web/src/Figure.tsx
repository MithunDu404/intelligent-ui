import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Origin } from "./agent.ts";
import { checkNumbers, doubtful, type Checked } from "./check-numbers.ts";
import { DataEditor } from "./DataEditor.tsx";
import { copyWords } from "./copy.ts";
import { canEdit, progressOf, type Change } from "./edit-spec.ts";
import { langOf, type Item } from "./entries.ts";
import { isChart, type Chart } from "./kinds.ts";
import { COMPONENT_META, Icon, IconButton, Kind, type IconName } from "./icons.tsx";
import { Choice, Menu } from "./Menu.tsx";
import { keepFocus } from "./keep-focus.ts";
import { carry, labelsIn, openFrom, type Labels } from "./motion.ts";
import { PickContext, type Sort } from "./pick.ts";
import { canShare, copyImage, download, saveImage, shareImage } from "./save-image.ts";
import { Notice, reasonOf } from "./Notice.tsx";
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

/** The same in two or three words, for the line under a visual. */
export function sourceTag(origin: Origin, checked: Checked | null): { icon: IconName; text: string } {
  const own = origin === "user" || origin === "both";
  if (own && checked) {
    const { total, missing: { size } } = checked;
    return size ? { icon: "info", text: size === total ? "AI's numbers" : `AI filled ${size} of ${total}` } : { icon: "check", text: total === 1 ? "Your number" : "Your numbers" };
  }
  return { user: { icon: "check", text: "Your message" }, memory: { icon: "info", text: "AI memory" }, both: { icon: "info", text: "Partly AI memory" },
    estimate: { icon: "alert", text: "AI estimate" }, apps: { icon: "plug", text: "Your apps" }, sample: { icon: "info", text: "Sample" } }[origin] as { icon: IconName; text: string };
}

/** Photos, videos and recordings are found by name, so nobody has looked whether they fit. */
const foundText = (spec: AnySpec | null) => (spec?.component === "molecule" && spec.found?.page ? `The structure is from ${spec.found.structure ? "the Protein Data Bank" : "PubChem"}, found by name` : !spec || !("found" in spec) || !spec.found || !("files" in spec.found) ? null
  : spec.component === "photos" ? "Free photos, found by name. The captions are the AI's" : `Found ${spec.found.files[0]?.youtube ? "on YouTube " : ""}by name. The words are the AI's`);

type View = "own" | "other" | "table";
const LOOKS: Record<string, string> = { lines: "Lines", area: "Area", stacked_area: "Area", bars: "Bars", stacked_bars: "Stacked", bar_chart: "Bars", pie_chart: "Pie", funnel: "Funnel", treemap: "Treemap" };
const lookOf = (c: Chart) => (c.component === "line_chart" ? c.look ?? "lines" : c.component);
const viewName = (c: Chart) => LOOKS[lookOf(c)];
const viewKind = (c: Chart) => (/bars$/.test(lookOf(c)) ? "bar_chart" : c.component);
/** Bars and lines turn into one another by themselves. Between any other two forms, the names and numbers travel. */
const familyOf = (s: AnySpec) => (s.component === "line_chart" ? "bar_chart" : s.component);
const NONE: string[] = [];
/** Besides charts, what can be saved as an image. */
const PICTURES = new Set(["diagram", "timeline", "plot", "geometry", "drawing", "animation", "network", "scene3d", "globe", "molecule", "score", "sound"]);

interface FigureActions {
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
  onSettings?: (page?: "keys" | "models") => void;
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
  const [told, setTold] = useState("");
  const version = `${item.at}/${item.versions?.length}/${item.streaming}`;
  const versionNow = useRef(version);
  versionNow.current = version;
  const [problem, setProblem] = useState({ version, why: "" });
  const unshown = problem.version === version ? problem.why : "";   // why it could not be drawn
  const [big, setBig] = useState(false);
  const [editing, setEditing] = useState(false);
  const [asking, setAsking] = useState(false);   // where it came from is open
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
  useEffect(() => { setView("own"); setEditing(false); setAsking(false); setSort(null); }, [item.streaming, item.at, item.versions?.length]);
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
  const broken = item.failed ?? (item.streaming ? "" : unshown || (!complete ? "part of it didn't arrive" : spec?.component === "map" && spec.route && !spec.found ? "the way was never looked up" : ""));
  const usable = !item.streaming && complete && !unshown;
  const formOf = (v: View) => (v === "table" && chart ? chartAsTable(chart) : v === "other" && other ? other : spec ?? item.spec) as AnySpec;
  const shown = useMemo(() => formOf(view), [view, chart, other, item.spec]);   // eslint-disable-line react-hooks/exhaustive-deps
  const views: [View, string, string][] = !chart || chart.component === "gauge" ? [] : !other ? [["own", chart.component === "timeline" ? "Timeline" : "Chart", viewKind(chart)], ["table", "Table", "table"]]
    : [...([["own", viewName(chart), viewKind(chart)], ["other", viewName(other), viewKind(other)]] as [View, string, string][]).sort((a, b) => Number(b[1] === "Bars") - Number(a[1] === "Bars")), ["table", "Table", "table"]];

  const checked = useMemo(() => {
    if (!spec || !said || item.streaming || item.req.origin === "sample") return null;
    return checkNumbers(spec, new Set([...said, ...(item.typed ?? [])]));
  }, [spec, said, item.streaming, item.req.origin, item.typed]);
  const found = spec?.component === "map" && spec.found?.km ? "Places and road from OpenStreetMap" : foundText(spec);
  const source = found ?? sourceText(item.req.origin, checked, !!item.typed?.length);
  const tag = found ? { icon: "search" as const, text: "Found online" } : sourceTag(item.req.origin, checked);
  const someMissing = !!checked && (item.req.origin === "user" || item.req.origin === "both") && checked.missing.size > 0 && checked.missing.size < checked.total;
  const marking = asking && someMissing;
  const versions = item.versions;
  const at = item.at ?? 0;
  const ends = scale?.join() ?? "";
  const picking = useMemo(() => ({
    id: item.id, live: live.current, big, picked, marked: linked?.length ? linked : marking && spec?.component === "globe" ? doubtful(spec, checked.missing) : item.marked ?? NONE, toggle: usable ? onPick : undefined, doubt: marking ? checked.missing : undefined,
    doubtful: marking && spec ? doubtful(spec, checked.missing) : NONE, sort, onSort: setSort,
    scale: ends ? ends.split(",").map(Number) : null,
  }), [picked, linked, item.marked, usable, onPick, marking, checked, spec, sort, ends, big, item.id, live.current]);   // eslint-disable-line react-hooks/exhaustive-deps

  function tell(text: string) {
    setTold(text);
    clearTimeout(quiet.current);
    quiet.current = window.setTimeout(() => setTold(""), 2500);
  }
  useEffect(() => () => clearTimeout(quiet.current), []);

  const asShown = () => shownSpec(spec, item.spec as AnySpec, view, sort);
  async function copy() {
    try { await copyWords(copyText(asShown())); tell("Copied"); }
    catch (e) { tell(`Couldn't copy: ${(e as Error).message}`); }
  }
  async function picture(use: typeof saveImage, done: string) {
    const svg = box.current!.querySelector<SVGSVGElement>(".figure-body svg.picture, .figure-body > :not(:has(svg.picture)) svg");
    if (!svg) return tell("It is still being drawn. Try again in a moment");
    try { await use(svg, { title: title || name, unit: spec?.component === "plot" ? spec.curves.map((c) => c.label ?? c.formula).join(", ") : unit, source: broken ? "Incomplete: the drawing stopped early" : source, theme }); tell(done); }
    catch (e) { if ((e as Error).name !== "AbortError") tell(`That didn't work: ${(e as Error).message}`); }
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
  const share = canSave && canShare();
  const editable = usable && item.changing === undefined && onEdited && spec && spec.component !== "math" && canEdit(spec);

  return (
    <section ref={box} className={`figure figure-${shown && view !== "own" ? (shown as AnySpec).component : item.component ?? "any"}${big ? " figure-big" : ""}`}
      aria-labelledby={titleId} aria-busy={item.streaming || item.changing !== undefined}>
      <header className="figure-head">
        <h3 id={titleId} tabIndex={-1} lang={title ? langOf(title) : undefined} className={title ? undefined : "sr-only"}>
          {title || name}{title && unit && <span className="unit">{unit}</span>}
        </h3>
        {!editing && <span className="figure-tools">
          {versions && onStep && <>
            <span className="sr-only" role="status">{versions[at].what}. Version {at + 1} of {versions.length}</span>
            <IconButton icon="undo" label="Undo" title={`Undo: ${versions[at].what} (Ctrl+Z)`} aria-disabled={at === 0 || item.changing !== undefined} onClick={() => { if (at > 0 && item.changing === undefined) onStep(at - 1); }} />
            {at < versions.length - 1 && <IconButton icon="redo" label="Redo" title={`Redo: ${versions[at + 1].what} (Ctrl+Shift+Z)`} aria-disabled={item.changing !== undefined} onClick={() => { if (item.changing === undefined) onStep(at + 1); }} />}
          </>}
          {big ? <>
            {canSave && (share ? <IconButton icon="share" label="Share" onClick={() => void picture(shareImage, "Shared")} /> : <IconButton icon="download" label="Save image" onClick={() => void save()} />)}
            <IconButton icon="close" label="Close" size={20} onClick={() => setBig(false)} />
          </> : usable ? <>
            <IconButton icon="expand" label="Full screen" onClick={() => setBig(true)} />
            {onStopCompare ? <IconButton icon="close" label="Stop comparing" onClick={onStopCompare} /> : <Menu label="More" about={title || name}>
              {editable && <Choice icon="pen" onClick={() => setEditing(true)}>Edit data</Choice>}
              {best && onChange && item.changing === undefined && <Choice icon="sort" onClick={() => onChange("largest_first")}>Largest first</Choice>}
              {onCompare && <Choice icon="compare" onClick={onCompare}>Compare</Choice>}
              {onCompareBefore && <Choice icon="undo" onClick={onCompareBefore}>Compare with before</Choice>}
              <Choice icon="copy" onClick={() => void copy()}>Copy as text</Choice>
              {share ? <Choice icon="share" onClick={() => void picture(shareImage, "Shared")}>Share image</Choice> : canSave && "clipboard" in navigator && <Choice icon="image" onClick={() => void picture(copyImage, "Image copied")}>Copy image</Choice>}
              {canSave && <Choice icon="download" onClick={() => void save()}>Save image</Choice>}
              {canCsv && <Choice icon="table" onClick={saveCsv}>Save as CSV</Choice>}
              <Choice icon="trash" danger onClick={onRemove}>Remove</Choice>
            </Menu>}
          </> : !item.streaming && <IconButton icon={onStopCompare ? "close" : "trash"} danger={!onStopCompare} label={onStopCompare ? "Stop comparing" : "Remove"} onClick={onStopCompare ?? onRemove} />}
        </span>}
      </header>
      <PickContext value={picking}>
        <div ref={body} className="figure-body" data-visual={item.id}>
          {editing && editable ? <DataEditor id={item.id} spec={spec} onCancel={() => { setEditing(false); keepFocus(titleId); }} onSave={(next) => { setEditing(false); onEdited(next); keepFocus(titleId); }} />
            : item.spec !== undefined && (complete || item.streaming)
              ? <VisualCard spec={shown} component={item.component} streaming={item.streaming} onFail={onFail} />
              : item.streaming && <Skeleton component={item.component} label={drawing} />}
        </div>
      </PickContext>
      {big && pickBar}
      {!editing && <footer className="figure-foot">
        {item.streaming ? <span>{drawing}{progressOf(item.spec)}</span>
          : item.changing !== undefined ? <span role="status">Changing it…</span>
          : broken ? (
            <Notice compact tone={broken === "Stopped" ? "info" : "error"} title={broken === "Stopped" ? "Stopped early" : "Couldn't draw this"}
              actions={<>
                {onSettings && /Settings|key|credit|model/i.test(broken) && <button type="button" className="btn" onClick={() => onSettings(/key|credit/i.test(broken) ? "keys" : "models")}>Open Settings</button>}
                <button type="button" className="btn" onClick={onRedraw}>Draw again</button>
              </>}>{broken !== "Stopped" && reasonOf(broken)}</Notice>
          ) : told ? <span role="status">{told}</span> : (
            <button type="button" className="source" aria-expanded={asking} title={source} onClick={() => setAsking(!asking)}>
              <Icon name={tag.icon} size={14} /><span>{tag.text}{item.req.assumed && <>, assumes <span lang={langOf(item.req.assumed)}>{item.req.assumed}</span></>}</span></button>
          )}
        {big && picked.length > 0 && onAsk && <button type="button" className="btn btn-sm" onClick={() => { setBig(false); onAsk(); }}>Ask about {picked.length > 1 ? "them" : "it"}</button>}
        {views.length > 0 && usable && (
          <div className="switch switch-icons" role="group" aria-label="Show as">
            {views.map(([v, label, of]) => <button key={v} type="button" aria-pressed={view === v} aria-label={label} title={label} onClick={() => show(v)}><Kind of={of} size={15} /></button>)}
          </div>
        )}
        {asking && usable && !broken && (
          <div className="source-more">
            <p>{source}.{marking && ` They are ${chart && view !== "table" ? "outlined" : "dotted"} now.`}</p>
            {item.req.assumed && <p>Assumed: <span lang={langOf(item.req.assumed)}>{item.req.assumed}</span></p>}
            {versions && <p>{versions[at].what}. Version {at + 1} of {versions.length}.</p>}
          </div>
        )}
      </footer>}
    </section>
  );
}
