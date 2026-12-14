import { useMemo, useRef, useState, type PointerEvent } from "react";
import { partsOf } from "../edit-spec.ts";
import { CannotDraw } from "../kinds.ts";
import { pointAt, usePicking } from "../pick.ts";
import { PickList } from "../PickList.tsx";
import { Skeleton } from "../Skeleton.tsx";
import { CHART_COLORS, useTheme } from "../theme.ts";
import { measure, useWidth } from "../use-width.ts";
import type { Network } from "../visual-spec.gen.ts";
import { LINE, layOut, lineOf, wordsOf } from "./network-layout.ts";

const WORDS = 16;          // links: with more than this, their words show only for the one pointed at
const MOVED = 4;           // px: less than this is a click

/** Who or what is linked to whom. Pointing at one shows its own links. */
export default function NetworkView({ spec, streaming }: { spec: Network; streaming: boolean }) {
  const { ref, width } = useWidth();
  const { picked, marked, toggle, live } = usePicking();
  const c = CHART_COLORS[useTheme()];
  const [over, setOver] = useState("");
  const laid = useMemo(() => (width > 0 && !streaming ? layOut(spec, width, measure) : { dots: [], edges: [], height: 0, unknown: [], more: 0, moreLinks: 0 }), [spec, width, streaming]);
  const [put, setPut] = useState<{ laid: typeof laid; at: Record<string, [number, number]> }>({ laid, at: {} });   // dragged by hand
  const drag = useRef<{ name: string; dx: number; dy: number; from: [number, number]; moved: boolean } | null>(null);
  const dragged = useRef(false);
  const inside = useRef("");
  if (!streaming && !spec.nodes.length) throw new CannotDraw("it has nothing in it");

  const hand = put.laid === laid ? put.at : {};
  const dots = laid.dots.map((d) => (hand[d.name] ? { ...d, x: hand[d.name][0], y: hand[d.name][1] } : d));
  const groups = [...new Set(spec.nodes.flatMap((n) => n.group ?? []))];
  const color = (group: string | null) => (!groups.length ? c.palette[0] : group === null || groups.indexOf(group) >= c.palette.length ? c.muted : c.palette[groups.indexOf(group)]);
  const key = groups.slice(0, c.palette.length);
  const on = over ? [over] : picked.length ? picked : marked;
  const touches = (e: { link: { source: string; target: string } }) => on.includes(e.link.source) || on.includes(e.link.target);
  const lit = new Set([...on, ...laid.edges.filter(touches).flatMap((e) => [e.link.source, e.link.target])]);
  const said = laid.edges.filter((e) => (on.length ? touches(e) : laid.edges.length <= WORDS));
  const spots = wordsOf(dots, said, measure, width);
  const told = dots.find((d) => d.name === (over || picked.at(-1)));
  const links = told ? laid.edges.filter((e) => e.link.source === told.name || e.link.target === told.name).length : 0;

  const spot = (e: PointerEvent<SVGGElement>) => { const box = e.currentTarget.ownerSVGElement!.getBoundingClientRect(); return [e.clientX - box.left, e.clientY - box.top] as const; };
  function down(e: PointerEvent<SVGGElement>, name: string, x: number, y: number) {
    if (e.button !== 0 || e.pointerType === "touch") return;   // a finger scrolls the page
    dragged.current = false;
    drag.current = { name, dx: x - spot(e)[0], dy: y - spot(e)[1], from: [e.clientX, e.clientY], moved: false };
  }
  function moving(e: PointerEvent<SVGGElement>, d: { r: number; half: number; lines: string[] }) {
    if (!e.buttons) drag.current = null;   // let go of outside the picture
    const p = drag.current;
    if (!p || (!p.moved && Math.hypot(e.clientX - p.from[0], e.clientY - p.from[1]) < MOVED)) return;
    if (!p.moved) e.currentTarget.setPointerCapture?.(e.pointerId);
    p.moved = true;
    const padX = Math.max(d.r, d.half) + 4;
    const x = padX * 2 > width ? width / 2 : Math.min(width - padX, Math.max(padX, spot(e)[0] + p.dx));
    const y = Math.min(laid.height - d.r - 4 - d.lines.length * LINE, Math.max(d.r + 4, spot(e)[1] + p.dy));
    setPut({ laid, at: { ...hand, [p.name]: [x, y] } });
  }
  return (
    <div className="network" role="group" aria-label={spec.title}>
      {key.length > 0 && <ul className="network-key">{key.map((g) => <li key={g}><i style={{ background: color(g) }} />{g}</li>)}{spec.nodes.some((n) => color(n.group) === c.muted) && <li><i style={{ background: c.muted }} />Others</li>}</ul>}
      {streaming && <Skeleton component="network" />}
      <div ref={ref}>
        {width > 0 && dots.length > 0 && (
          <svg className={`picture${toggle ? " can-pick" : ""}${live ? " timeline-live" : ""}`} width={width} height={laid.height} aria-hidden="true">
            {laid.edges.map((e, i) => {
              const { path, head } = lineOf(dots[e.from], dots[e.to], e.bend, spec.directed ? 8 : 0);
              return <g key={i} className={`network-link${on.length ? (touches(e) ? " network-lit" : " network-faint") : ""}`}><path d={path} strokeWidth={e.wide} />{spec.directed && <polygon points={head} />}</g>;
            })}
            {dots.map((d) => (
              <g key={d.name} className={`timeline-event network-dot${on.length && !lit.has(d.name) ? " timeline-dim" : ""}${picked.includes(d.name) ? " network-on" : ""}`}
                onPointerEnter={() => { inside.current = d.name; setOver(d.name); }} onPointerLeave={() => { inside.current = ""; if (!drag.current) setOver(""); }} onPointerDown={(e) => down(e, d.name, d.x, d.y)} onPointerMove={(e) => moving(e, d)}
                onPointerUp={() => { dragged.current = !!drag.current?.moved; drag.current = null; if (inside.current !== d.name) setOver(""); }} onPointerCancel={() => { drag.current = null; }}
                onClick={(e) => { if (!dragged.current) toggle?.(d.name, e.shiftKey); dragged.current = false; }}>
                <circle className="timeline-hit" cx={d.x} cy={d.y} r={Math.max(22, d.r + 6)} />
                <circle className="network-body" cx={d.x} cy={d.y} r={d.r} fill={color(d.group)} />
                {d.lines.map((l, n) => <text key={n} className="timeline-label" x={d.x} y={d.y + d.r + 17 + n * LINE} textAnchor="middle">{l}</text>)}
              </g>
            ))}
            {said.map((e, i) => spots[i] && <text key={i} className="timeline-label network-word" x={spots[i][0]} y={spots[i][1] + 4} textAnchor="middle">{e.link.label}</text>)}
          </svg>
        )}
      </div>
      {!streaming && <p className="stage-note" aria-live="polite">{told ? <><b>{told.name}</b>. {told.note ? `${told.note} ` : ""}<span className="quiet">{told.group ? `${told.group}, ` : ""}{links === 1 ? "1 link" : `${links} links`}</span></>
        : <span className="quiet">{pointAt()} one to see its links</span>}</p>}
      {!streaming && laid.unknown.length > 0 && <p className="problem" role="status">Some links are left out, because these are not in the list: {laid.unknown.slice(0, 5).join(", ")}{laid.unknown.length > 5 && ` and ${laid.unknown.length - 5} more`}.</p>}
      {!streaming && laid.more > 0 && <p className="problem" role="status">Only the first {laid.dots.length} are drawn. {laid.more} more don't fit.</p>}
      {!streaming && laid.moreLinks > 0 && <p className="problem" role="status">Only the first {laid.edges.length} links are drawn. {laid.moreLinks} more don't fit.</p>}
      {!streaming && laid.edges.length > 0 && <ul className="sr-only">{laid.edges.map((e, i) => <li key={i}>{e.link.source} {spec.directed ? "to" : "and"} {e.link.target}{e.link.label ? `: ${e.link.label}` : ""}{e.link.weight !== null ? ` (${e.link.weight})` : ""}</li>)}</ul>}
      {!streaming && <PickList parts={partsOf(spec)} label={spec.title} spec={spec} />}
    </div>
  );
}
