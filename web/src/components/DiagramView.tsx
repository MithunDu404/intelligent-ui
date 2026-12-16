import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type MouseEvent } from "react";
import { CURVE, MS, keep, recall, still } from "../motion.ts";
import { usePicking } from "../pick.ts";
import { PickList } from "../PickList.tsx";
import { Ripple } from "../Ripple.tsx";
import { Sideways } from "../Sideways.tsx";
import type { Diagram } from "../visual-spec.gen.ts";
import { CHART_COLORS, FONT, useTheme, type ChartColors } from "../theme.ts";
import { mix, readableOn } from "./charts/drawing.ts";

export const look = (c: ChartColors) => {
  const hues = [...c.palette.slice(1), c.muted];   // palette[0] is the lit ink, too close to the words on a slice
  const pie = [...hues.map((hue) => mix(hue, c.page, 0.55)), ...hues.map((hue) => mix(hue, c.page, 0.78))];
  return {
  fontFamily: FONT, fontSize: "16px",
  background: c.page, mainBkg: mix(c.page, c.accent, 0.09), textColor: c.text, titleColor: c.text, lineColor: c.muted,
  quadrant1Fill: mix(c.page, c.accent, 0.2), quadrant2Fill: mix(c.page, c.accent, 0.08), quadrant3Fill: c.page, quadrant4Fill: mix(c.page, c.accent, 0.08),
  quadrantPointFill: c.accent, quadrantPointTextFill: c.text, quadrantTitleFill: c.text, quadrantXAxisTextFill: c.muted, quadrantYAxisTextFill: c.muted, quadrantInternalBorderStrokeFill: c.border, quadrantExternalBorderStrokeFill: c.border,
  ...Object.fromEntries([1, 2, 3, 4].map((i) => [`quadrant${i}TextFill`, c.muted])),
  primaryColor: c.surface, primaryTextColor: c.text, primaryBorderColor: c.text,
  secondaryColor: c.page, secondaryTextColor: c.text, secondaryBorderColor: c.border,
  tertiaryColor: c.page, tertiaryTextColor: c.text, tertiaryBorderColor: c.border,
  nodeBorder: c.text, clusterBkg: c.page, clusterBorder: c.border, edgeLabelBackground: c.page,
  actorBkg: c.surface, actorBorder: c.text, actorLineColor: c.border, signalColor: c.text, signalTextColor: c.text,
  labelBoxBkgColor: c.page, labelBoxBorderColor: c.border, activationBkgColor: c.grid, activationBorderColor: c.border,
  noteBkgColor: c.page, noteBorderColor: c.border, noteTextColor: c.text,
  ...Object.fromEntries(Array.from({ length: 12 }, (_, i) => [
    [`cScale${i}`, c.grid], [`cScaleLabel${i}`, c.text], [`cScalePeer${i}`, c.border], [`cScaleInv${i}`, c.border],
  ]).flat()),
  ...Object.fromEntries(pie.map((hue, i) => [`pie${i + 1}`, hue])),
  pieStrokeColor: c.page, pieOuterStrokeColor: c.page, pieOpacity: "1", pieSectionTextColor: readableOn(pie[0], c.page, c.text), pieSectionTextSize: "18px",
  ...Object.fromEntries([c.text, ...c.palette, c.muted, c.soft].slice(0, 8).flatMap((hue, i) => [[`git${i}`, hue], [`gitInv${i}`, c.page], [`gitBranchLabel${i}`, c.page]])),
  commitLabelColor: c.text, commitLabelBackground: c.page, commitLabelFontSize: "14px",
  ...Object.fromEntries([...c.palette, c.muted, c.border, c.text].slice(0, 6).map((hue, i) => [`actor${i}`, hue])),
  faceColor: c.surface, sectionBkgColor: c.grid, sectionBkgColor2: c.grid, altSectionBkgColor: c.page, gridColor: c.border, taskBkgColor: c.soft, taskBorderColor: c.soft, taskTextColor: c.text, taskTextDarkColor: c.text,
  taskTextOutsideColor: c.text, activeTaskBkgColor: mix(c.accent, c.page, 0.5), activeTaskBorderColor: c.accent, doneTaskBkgColor: c.grid, doneTaskBorderColor: c.border, critBkgColor: mix(c.palette[1], c.page, 0.5), critBorderColor: c.palette[1], todayLineColor: c.palette[1],
  packet: { startByteColor: c.muted, endByteColor: c.muted, labelColor: c.text, blockStrokeColor: c.border, blockFillColor: c.surface, startByteFontSize: "13px", endByteFontSize: "13px", labelFontSize: "15px", titleColor: c.text },
  };
};

/** Boxes of a flowchart, branches of a mind map, people in a sequence, tasks of a plan, points of a 2 by 2. */
const BOX = "g.node, g.mindmap-node, g:has(> rect.actor), g.data-point, text[class*='taskText']";
/** Lines that would change our look. */
const SETTINGS = /%%\{[^]*?\}%%[ \t]*\n?/g;
const MIN_PLAN = 760;   // px: a narrower plan scrolls sideways
const nameOf = (box: Element) => (box.textContent ?? "").replace(/\s+/g, " ").trim();

const EDGE = "path.flowchart-link, path.edge, path.relation, path.transition, line[class*='messageLine'], path[class*='messageLine']";
const FOLLOW = 40;      // ms between one box and the next
const FOLLOWERS = 8;

let drawings = 0;
let before: Promise<unknown> = Promise.resolve();
/** Mermaid keeps one set of settings for the whole page, so diagrams are drawn one after another. */
function inTurn<T>(draw: () => Promise<T>): Promise<T> {
  const now = before.then(draw, draw);
  before = now.catch(() => {});   // whoever asked for it is told
  return now;
}
/** What is wrong with a diagram, without the drawing of arrows Mermaid puts under it. */
const reasonOf = (e: unknown) => {
  const [first] = (e instanceof Error ? e.message : String(e)).split("\n");
  const line = /line (\d+)/i.exec(first)?.[1];
  return line ? `line ${line} of the diagram can't be read` : "the diagram can't be read";
};

interface Spots { boxes: Map<string, [number, number]>; edges: Set<string> }

/** Boxes that were there slide to their new spot. New ones appear in reading order, and the arrows between them are drawn. */
function arrange(svg: SVGSVGElement, was: Spots | undefined, move: boolean): Spots {
  const frame = svg.getBoundingClientRect();
  const scale = frame.width / (svg.viewBox.baseVal?.width || frame.width) || 1;
  const spot = (box: Element): [number, number] => {
    const r = box.getBoundingClientRect();
    return [(r.left + r.width / 2 - frame.left) / scale, (r.top + r.height / 2 - frame.top) / scale];
  };
  const boxes = [...svg.querySelectorAll<SVGGElement>(BOX)].map((el) => ({ el, name: nameOf(el), at: spot(el) })).sort((a, b) => a.at[0] + a.at[1] - b.at[0] - b.at[1]);
  const edges = [...svg.querySelectorAll<SVGGeometryElement>(EDGE)].map((el, i) => ({ el, key: el.dataset.id ?? String(i) }));
  const now: Spots = { boxes: new Map(boxes.map((b) => [b.name, b.at])), edges: new Set(edges.map((e) => e.key)) };
  if (!move || still()) return now;
  let n = 0;
  for (const { el, name, at } of boxes) {
    const from = was?.boxes.get(name);
    if (!from) el.animate([{ opacity: 0 }, {}], { duration: MS.leave, delay: Math.min(n++, FOLLOWERS) * FOLLOW, easing: CURVE.out, fill: "backwards" });
    else if (Math.hypot(from[0] - at[0], from[1] - at[1]) > 1) el.animate([{ translate: `${from[0] - at[0]}px ${from[1] - at[1]}px` }, { translate: "0px 0px" }], { duration: MS.move, easing: CURVE.move });
  }
  let m = 0;
  for (const { el, key } of edges) {
    if (was?.edges.has(key)) continue;
    const timing = { duration: MS.move, delay: Math.min(++m, FOLLOWERS) * FOLLOW, easing: CURVE.move, fill: "backwards" as const };
    const length = el.getTotalLength();
    if (!length) continue;
    if (getComputedStyle(el).strokeDasharray !== "none") { el.animate([{ opacity: 0 }, {}], timing); continue; }
    el.style.markerEnd = "none";   // the arrowhead waits for its line
    const line = el.animate([{ strokeDasharray: `${length}`, strokeDashoffset: length }, { strokeDasharray: `${length}`, strokeDashoffset: 0 }], timing);
    line.onfinish = line.oncancel = () => { el.style.markerEnd = ""; };
  }
  if (!was) for (const el of svg.querySelectorAll(".edgeLabel, .messageText")) el.animate([{ opacity: 0 }, {}], { duration: MS.leave, delay: MS.move, easing: CURVE.out, fill: "backwards" });
  return now;
}

export default function DiagramView({ spec, streaming, onFail }: { spec: Diagram; streaming: boolean; onFail?: (why?: string) => void }) {
  const source = spec.mermaid.replace(SETTINGS, "");
  const id = "m" + useId().replace(/[^a-zA-Z0-9]/g, "");
  const theme = useTheme();
  const [svg, setSvg] = useState<string>("");
  const [bad, setBad] = useState<{ source: string; why: string } | null>(null);
  const [room, setRoom] = useState(0);       // px: only a plan is drawn to fit
  const plan = /^\s*gantt\b/m.test(source);
  useEffect(() => {
    let live = true;
    inTurn(async () => {
      if (!live) return;
      const mermaid = (await import("mermaid")).default;
      await document.fonts.load(`16px ${FONT}`, source);   // node sizes are measured with the real font
      mermaid.initialize({
        startOnLoad: false,
        securityLevel: "strict",                     // strict: Mermaid sanitizes its SVG with DOMPurify
        theme: "base", darkMode: theme === "dark", fontFamily: FONT,
        themeVariables: look(CHART_COLORS[theme]),
        flowchart: { curve: "linear", padding: 14, nodeSpacing: 36, rankSpacing: 52 },
        sequence: { height: 44, mirrorActors: false },
        gantt: { useWidth: Math.max(MIN_PLAN, room), barHeight: 34, barGap: 8, topPadding: 50, gridLineStartPadding: 20, leftPadding: 110, rightPadding: 40, fontSize: 14, sectionFontSize: 14 },
        packet: { bitWidth: 22, rowHeight: 44 },
        gitGraph: { rotateCommitLabel: false },
      });
      await mermaid.parse(source);           // throws on bad syntax
      const { svg } = await mermaid.render(`${id}-${drawings++}`, source);   // Mermaid takes an older drawing with the same id off the page
      if (live) { setSvg(svg); setBad(null); }
    }).catch((e: unknown) => { if (live) setBad({ source, why: reasonOf(e) }); });
    return () => { live = false; };
  }, [source, id, theme, room]);
  const failed = !streaming && bad?.source === source ? bad.why : "";   // while it is written, the last good picture stays
  useEffect(() => { if (failed) onFail?.(failed); }, [bad, failed, onFail]);
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!plan) return;
    const ro = new ResizeObserver(() => setRoom(box.current!.parentElement!.clientWidth));
    ro.observe(box.current!.parentElement!);
    return () => ro.disconnect();
  }, [plan]);
  const { id: visual, live, picked, toggle } = usePicking();
  const spots = useRef<Spots | undefined>(undefined);
  useLayoutEffect(() => () => { if (spots.current) keep(`diagram-${visual}`, spots.current); }, [visual]);
  useLayoutEffect(() => {
    const drawn = box.current!.querySelector("svg");
    if (!drawn) return;
    const was = spots.current ?? (live ? undefined : recall<Spots>(`diagram-${visual}`));
    spots.current = arrange(drawn, was, !!was || live === "data");
  }, [svg]);   // eslint-disable-line react-hooks/exhaustive-deps
  const [names, setNames] = useState<string[]>([]);
  useEffect(() => { setNames([...new Set([...box.current!.querySelectorAll(BOX)].map(nameOf).filter(Boolean))]); }, [svg]);
  useEffect(() => { for (const b of box.current!.querySelectorAll(BOX)) b.classList.toggle("box-on", picked.includes(nameOf(b))); }, [svg, picked]);
  function press(e: MouseEvent) {
    const hit = (e.target as Element).closest(BOX);
    if (hit && nameOf(hit)) toggle?.(nameOf(hit), e.shiftKey);
  }
  const natural = /max-width:\s*([\d.]+px)/.exec(svg)?.[1];
  return (
    <div className="diagram" role="group" aria-label={spec.title}>
      {/* Mermaid's strict mode sanitizes its own SVG output with DOMPurify. */}
      <Sideways className="diagram-box" label={spec.title}>
        <div ref={box} className={toggle ? "diagram-svg can-pick" : "diagram-svg"} onClick={press} style={{ "--natural": natural } as CSSProperties} dangerouslySetInnerHTML={{ __html: failed ? "" : svg }} />
      </Sideways>
      {!streaming && <PickList parts={names.map((name) => ({ name }))} label={spec.title} />}
      {!svg && !failed && <div className="skeleton skeleton-diagram" aria-hidden="true"><Ripple /></div>}
    </div>
  );
}
