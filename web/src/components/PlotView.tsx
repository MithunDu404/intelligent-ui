import { useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import katex from "katex";
import { partsOf } from "../edit-spec.ts";
import { CannotDraw } from "../kinds.ts";
import { keep, recall } from "../motion.ts";
import { usePicking } from "../pick.ts";
import { PickList } from "../PickList.tsx";
import { CHART_COLORS, useTheme } from "../theme.ts";
import { measure, useWidth } from "../use-width.ts";
import type { Plot } from "../visual-spec.gen.ts";
import { Grid, Numbers, Tag, placeIn, pointOn } from "./Plane.tsx";
import { drawable, plainNumber, squared, zoomed, type Frame, type XY } from "./plane-math.ts";
import { firstFrame, marksAt, piecesOf, readPlot, troubles, type Values } from "./plot-read.ts";

const MOVED = 4;      // px before a press is a drag
const REACH = 14;     // px from a curve that still counts as pressing it

const tex = (source: string) => ({ __html: katex.renderToString(source, { throwOnError: false, trust: false }) });

/** Curves on a grid, with sliders for what can change in them. */
export default function PlotView({ spec, streaming }: { spec: Plot; streaming: boolean }) {
  const { ref, width } = useWidth();
  const { id, picked, marked, toggle, live } = usePicking();
  const c = CHART_COLORS[useTheme()];
  const read = useMemo(() => readPlot(spec), [spec]);
  const [moved, setMoved] = useState<Values>(() => recall<Values>(`plot-${id}`) ?? {});
  const values = { ...read.start, ...Object.fromEntries(Object.entries(moved).filter(([k]) => k in read.start)) };
  const latest = useRef(moved);
  latest.current = moved;
  useEffect(() => () => { if (Object.keys(latest.current).length) keep(`plot-${id}`, latest.current); }, [id]);

  const height = width < 520 ? 320 : 400;
  const first = useMemo(() => (width ? firstFrame(spec, read, width, height) : null), [spec, read, width, height]);
  const [seen, setSeen] = useState<Frame | null>(null);
  useEffect(() => setSeen(null), [spec]);
  const frame = seen && read.round ? squared(seen, width, height) : seen ?? first;
  const place = frame && placeIn(frame, width, height);
  const [at, setAt] = useState<number | null>(null);      // where the pointer is, along x
  const press = useRef<{ x: number; y: number; frame: Frame; drag: boolean } | null>(null);

  const key = JSON.stringify([values, frame]);
  const drawn = useMemo(() => (frame ? read.lines.map((l) => piecesOf(l, values, frame, Math.max(200, Math.round(width)))) : []), [read, key, width]);   // eslint-disable-line react-hooks/exhaustive-deps
  const marks = useMemo(() => marksAt(read, values), [read, key]);   // eslint-disable-line react-hooks/exhaustive-deps
  const color = (i: number) => c.palette[i] ?? c.muted;
  const colorOf = (line: unknown) => { const i = read.lines.findIndex((l) => l === line); return i < 0 ? c.text : color(i); };
  const on = picked.length ? picked : marked;
  const fade = (name: string) => (on.length && !on.includes(name) ? 0.25 : 1);
  const px = ([x, y]: XY) => `${place!.x(x).toFixed(1)},${Math.max(-1e4, Math.min(1e4, place!.y(y))).toFixed(1)}`;
  const path = (pieces: XY[][]) => pieces.map((p) => `M${p.map(px).join("L")}`).join("");

  function onDown(e: PointerEvent<SVGSVGElement>) {
    const [x, y] = pointOn(e);
    press.current = { x, y, frame: frame!, drag: false };
    if (e.pointerType === "mouse") e.currentTarget.setPointerCapture(e.pointerId);
  }
  function onMove(e: PointerEvent<SVGSVGElement>) {
    const [x, y] = pointOn(e);
    const from = press.current;
    if (from && e.pointerType === "mouse" && (from.drag || Math.hypot(x - from.x, y - from.y) > MOVED)) {
      from.drag = true;
      const [dx, dy] = [((from.x - x) / width) * (from.frame.x1 - from.frame.x0), ((y - from.y) / height) * (from.frame.y1 - from.frame.y0)];
      setSeen({ x0: from.frame.x0 + dx, x1: from.frame.x1 + dx, y0: from.frame.y0 + dy, y1: from.frame.y1 + dy });
      setAt(null);
    } else setAt(place!.backX(x));
  }
  function onUp(e: PointerEvent<SVGSVGElement>) {
    const from = press.current;
    press.current = null;
    if (!from || from.drag || !toggle) return;
    const [x, y] = pointOn(e);
    const dot = marks.find((m) => m.kind === "point" && Math.hypot(place!.x(m.x) - x, place!.y(m.y) - y) < REACH);
    const away = drawn.map((pieces) => Math.min(Infinity, ...pieces.flat().map(([a, b]) => Math.hypot(place!.x(a) - x, place!.y(b) - y))));
    const best = away.indexOf(Math.min(...away));
    const name = dot?.name ?? (away[best] < REACH ? read.lines[best].name : undefined);
    if (name !== undefined) toggle(name, e.shiftKey);
  }
  const readings = at === null ? [] : read.lines.flatMap((l, i) => {
    const { curve: { kind, start, end }, f } = l;
    if (!f || kind !== "y" || at < (start ?? -Infinity) || at > (end ?? Infinity)) return [];
    const y = f.at({ ...values, x: at });
    return Number.isFinite(y) ? [{ i, y }] : [];
  });
  const bad = troubles(read);
  if (!streaming && read.lines.every((l) => l.bad)) throw new CannotDraw(bad.join("; ") || "it has no curves");
  if (!streaming && first && !drawable(first)) throw new CannotDraw("its range is too large or too small");
  return (
    <div className="plot" role="group" aria-label={`${spec.title}. ${read.lines.map((l) => `${l.name}: ${l.curve.formula}`).join(". ")}`}>
      <ul className="plot-key">
        {read.lines.map((l, i) => l.f && (
          <li key={i} style={{ opacity: fade(l.name) }}>
            <button type="button" className="plot-curve" aria-pressed={picked.includes(l.name)} disabled={!toggle} onClick={(e) => toggle?.(l.name, e.shiftKey)}>
              <svg width="22" height="10" aria-hidden="true"><line x1="1" x2="21" y1="5" y2="5" stroke={color(i)} strokeWidth="3" strokeDasharray={l.curve.dashed ? "5 4" : undefined} strokeLinecap="round" /></svg>
              <span dangerouslySetInnerHTML={tex(`${l.curve.kind === "y" ? "y" : l.curve.kind === "polar" ? "r" : "x"} = ${l.f.tex(values)}${l.fy ? `,\\; y = ${l.fy.tex(values)}` : ""}`)} />
              {l.curve.label && <span className="quiet">{l.curve.label}</span>}
            </button>
          </li>
        ))}
      </ul>
      <div ref={ref} className="plane-box">
        {place && (
          <svg className={`picture plane${live ? " plane-live" : ""}`} width={width} height={height} aria-hidden="true" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp}
            onPointerLeave={() => setAt(null)} onPointerCancel={() => { press.current = null; setAt(null); }}>
            {marks.filter((m) => m.kind === "area").map((m) => {
              const [a, b] = [Math.min(m.x, m.to!), Math.max(m.x, m.to!)];
              const pieces = piecesOf({ ...m.line!, curve: { ...m.line!.curve, start: a, end: b } }, values, { ...frame!, x0: a, x1: b }, 200);
              return <path key={m.name} d={pieces.map((p) => `M${px([p[0][0], 0])}L${p.map(px).join("L")}L${px([p.at(-1)![0], 0])}Z`).join("")} fill={colorOf(m.line)} opacity={0.18 * fade(m.name)} />;
            })}
            <Grid place={place} />
            {drawn.map((pieces, i) => <path key={i} className={read.lines[i].curve.dashed ? "plot-line" : "plot-line plot-solid"} d={path(pieces)} pathLength={read.lines[i].curve.dashed ? undefined : 1} stroke={color(i)} strokeDasharray={read.lines[i].curve.dashed ? "7 6" : undefined}
              strokeWidth={picked.includes(read.lines[i].name) ? 4.5 : 2.5} opacity={fade(read.lines[i].name)} />)}
            <Numbers place={place} xLabel={spec.x_label} yLabel={spec.y_label} />
            {marks.map((m) => {
              const [x, y] = [place.x(m.x), place.y(m.y)];
              const wide = measure(m.text, 600) + 12;
              const left = x + wide > width && x > width / 2;
              const tagX = (x: number) => (left ? Math.max(x - 10, wide - 8) : Math.min(x + 10, width - wide + 8));
              if (m.kind === "area") return <Tag key={m.name} x={Math.max(60, Math.min(width - 60, place.x((m.x + m.to!) / 2)))} y={Math.min(height - 8, Math.max(16, (place.y(0) + place.y(m.line!.f!.at({ ...values, x: (m.x + m.to!) / 2 }) || 0)) / 2 + 5))} anchor="middle">{m.text}</Tag>;
              if (m.kind === "vertical") return <g key={m.name} opacity={fade(m.name)}><line className="plot-level" x1={x} x2={x} y1={0} y2={height} /><Tag x={tagX(x)} y={height - 12} anchor={left ? "end" : "start"}>{m.text}</Tag></g>;
              if (m.kind === "horizontal") return <g key={m.name} opacity={fade(m.name)}><line className="plot-level" x1={0} x2={width} y1={y} y2={y} /><Tag x={width - 8} y={y - 7} anchor="end">{m.text}</Tag></g>;
              const rise = m.slope === undefined ? 0 : (m.slope * (frame!.x1 - frame!.x0)) / width * (height / (frame!.y1 - frame!.y0));
              const reach = Math.min(width * 0.22, 140) / Math.hypot(1, rise);
              return (
                <g key={m.name} opacity={fade(m.name)}>
                  {m.slope !== undefined && <line className="plot-tangent" x1={x - reach} x2={x + reach} y1={y + rise * reach} y2={y - rise * reach} />}
                  <circle className="plot-dot" cx={x} cy={y} r={picked.includes(m.name) ? 7 : 5} fill={colorOf(m.line)} />
                  <Tag x={tagX(x)} y={Math.max(16, y - 11)} anchor={left ? "end" : "start"}>{m.text}</Tag>
                </g>
              );
            })}
            {at !== null && readings.length > 0 && <g className="plot-here">
              <line x1={place.x(at)} x2={place.x(at)} y1={0} y2={height} />
              {readings.map((r) => <circle key={r.i} cx={place.x(at)} cy={place.y(r.y)} r={4} fill={color(r.i)} />)}
            </g>}
          </svg>
        )}
        <p className="plot-readout" aria-hidden="true">{at !== null && readings.length > 0 && <>x {plainNumber(Number(at.toPrecision(3)))}{readings.map((r) => <span key={r.i} style={{ borderColor: color(r.i) }}>{plainNumber(Number(r.y.toPrecision(3)))}</span>)}</>}</p>
        <p className="plane-zoom">
          <button type="button" className="link" aria-label="Zoom in" onClick={() => setSeen(zoomed(frame!, 0.6))}>Closer</button>
          <button type="button" className="link" aria-label="Zoom out" onClick={() => setSeen(zoomed(frame!, 1 / 0.6))}>Further</button>
          {(seen || Object.keys(moved).length > 0) && <button type="button" className="link" onClick={() => { setSeen(null); setMoved({}); }}>Reset</button>}
        </p>
      </div>
      {(spec.sliders ?? []).length > 0 && (
        <div className="plot-sliders">
          {spec.sliders!.map((s) => (
            <label key={s.name}><span><i dangerouslySetInnerHTML={tex(s.name)} />{s.label && ` ${s.label}`}<b>{plainNumber(values[s.name])}</b></span>
              <input type="range" min={s.min} max={s.max} step={s.step > 0 ? s.step : "any"} value={values[s.name]} onChange={(e) => setMoved((m) => ({ ...m, [s.name]: Number(e.target.value) }))} /></label>
          ))}
        </div>
      )}
      {bad.length > 0 && !streaming && <p className="problem" role="status">Couldn't draw {bad.join("; ")}.</p>}
      {!streaming && <PickList parts={partsOf(spec)} label={spec.title} spec={spec} />}
    </div>
  );
}
