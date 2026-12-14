import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import katex from "katex";
import { partsOf } from "../edit-spec.ts";
import { BadFormula, readFormula } from "../formula.ts";
import { CannotDraw } from "../kinds.ts";
import { keep, recall } from "../motion.ts";
import { usePicking } from "../pick.ts";
import { PickList } from "../PickList.tsx";
import { CHART_COLORS, useTheme } from "../theme.ts";
import { measure, useWidth } from "../use-width.ts";
import type { Plot } from "../visual-spec.gen.ts";
import { Grid, Numbers, Tag, placeIn, pointOn, tagPlacer, useView } from "./Plane.tsx";
import { drawable, plainNumber, zoomAt, type Frame, type XY } from "./plane-math.ts";
import { firstFrame, marksAt, piecesOf, posAt, readPlot, troubles, type Values } from "./plot-read.ts";

const REACH = 14;     // px from a curve that still counts as pressing it

const tex = (source: string) => ({ __html: katex.renderToString(source, { throwOnError: false, trust: false }) });

/** The place on a curve nearest to a press, and how many px away it is. */
function closestOn(pieces: XY[][], target: XY, toPx: (p: XY) => XY): { world: XY; dist: number } | null {
  let bestDist = Infinity;
  let best: XY | null = null;
  for (const piece of pieces) {
    for (let k = 1; k < piece.length; k++) {
      const [a, b] = [toPx(piece[k - 1]), toPx(piece[k])];
      const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
      const len2 = dx * dx + dy * dy;
      const t = len2 ? Math.max(0, Math.min(1, ((target[0] - a[0]) * dx + (target[1] - a[1]) * dy) / len2)) : 0;
      const d = Math.hypot(target[0] - (a[0] + t * dx), target[1] - (a[1] + t * dy));
      if (d < bestDist) {
        bestDist = d;
        best = [piece[k - 1][0] + t * (piece[k][0] - piece[k - 1][0]), piece[k - 1][1] + t * (piece[k][1] - piece[k - 1][1])];
      }
    }
  }
  return best ? { world: best, dist: bestDist } : null;
}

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
  const view = useView(`plot-seen-${id}`, spec, first, width, height, read.round);
  const { frame, seen, show } = view;
  const place = frame && drawable(frame) ? placeIn(frame, width, height) : null;
  const [hover, setHover] = useState<XY | undefined>();
  const [playing, setPlaying] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ name: string; text: string; wrong?: string } | null>(null);
  const dirRef = useRef(1);
  const trace = useRef<{ line: number; pt: number; len: number } | null>(null);
  useEffect(() => {
    if (!playing) return;
    const s = read.sliders.find((x) => x.name === playing && !x.bad);
    if (!s) { setPlaying(null); return; }
    let raf = 0;
    let last = 0;
    const span = s.max - s.min;
    const tick = (now: number) => {
      if (last) {
        const dt = Math.min(0.05, (now - last) / 1000);
        setMoved((m) => {
          const cur = m[s.name] ?? s.value;
          let next = cur + dirRef.current * (span / 4) * dt;
          if (next >= s.max) { next = s.max; dirRef.current = -1; }
          else if (next <= s.min) { next = s.min; dirRef.current = 1; }
          return { ...m, [s.name]: next };
        });
      }
      last = now;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, read.sliders]);

  const key = JSON.stringify([values, frame]);
  const drawn = useMemo(() => (place ? read.lines.map((l) => piecesOf(l, values, frame!, Math.max(200, Math.round(width)))) : []), [read, key, width]);   // eslint-disable-line react-hooks/exhaustive-deps
  const marks = useMemo(() => marksAt(read, values), [read, key]);   // eslint-disable-line react-hooks/exhaustive-deps
  const color = (i: number) => c.palette[i] ?? c.muted;
  const colorOf = (line: unknown) => { const i = read.lines.findIndex((l) => l === line); return i < 0 ? c.text : color(i); };
  const on = picked.length ? picked : marked;
  const fade = (name: string) => (on.length && !on.includes(name) ? 0.25 : 1);
  const px = ([x, y]: XY) => `${place!.x(x).toFixed(1)},${Math.max(-1e4, Math.min(1e4, place!.y(y))).toFixed(1)}`;
  const toPx = ([x, y]: XY): XY => [place!.x(x), place!.y(y)];
  const path = (pieces: XY[][]) => pieces.map((p) => `M${p.map(px).join("L")}`).join("");

  function onMove(e: PointerEvent<SVGSVGElement>) {
    if (view.move(e)) { setHover(undefined); trace.current = null; }
    else if (e.pointerType === "mouse") { setHover(pointOn(e)); trace.current = null; }
  }
  function onUp(e: PointerEvent<SVGSVGElement>) {
    if (!view.up(e) || !toggle || !place) return;
    const [x, y] = pointOn(e);
    const dot = marks.find((m) => (m.kind === "point" || m.kind === "tangent") && Math.hypot(place.x(m.x) - x, place.y(m.y) - y) < REACH);
    const away = drawn.map((pieces) => closestOn(pieces, [x, y], toPx)?.dist ?? Infinity);
    const best = away.indexOf(Math.min(...away));
    const name = dot?.name ?? (away[best] < REACH ? read.lines[best].name : undefined);
    if (name !== undefined) toggle(name, e.shiftKey);
  }
  function onKey(e: KeyboardEvent<SVGSVGElement>) {
    if (!frame || e.ctrlKey || e.metaKey || e.altKey) return;
    const far = e.shiftKey ? 0.25 : 0.1;
    const [dx, dy] = { ArrowLeft: [-far, 0], ArrowRight: [far, 0], ArrowUp: [0, far], ArrowDown: [0, -far] }[e.key] ?? [0, 0];
    const [w, h] = [(frame.x1 - frame.x0) * dx, (frame.y1 - frame.y0) * dy];
    const along = { ",": -8, ".": 8 }[e.key];
    if (dx || dy) show({ x0: frame.x0 + w, x1: frame.x1 + w, y0: frame.y0 + h, y1: frame.y1 + h });
    else if (along) {
      const pickIdx = picked.length ? read.lines.findIndex((l) => picked.includes(l.name)) : -1;
      let walkIdx = -1;
      if (pickIdx >= 0) {
        if (read.lines[pickIdx].curve.kind !== "y" && drawn[pickIdx]?.some((p) => p.length)) walkIdx = pickIdx;
      } else if (trace.current && drawn[trace.current.line]?.some((p) => p.length) && read.lines[trace.current.line]?.curve.kind !== "y") {
        walkIdx = trace.current.line;
      } else if (hover && place) {
        const dists = drawn.map((pieces) => closestOn(pieces, hover, toPx)?.dist ?? Infinity);
        const best = dists.indexOf(Math.min(...dists));
        if (best >= 0 && dists[best] < Infinity && read.lines[best].curve.kind !== "y") walkIdx = best;
      } else {
        const firstOk = read.lines.findIndex((_, i) => drawn[i]?.some((p) => p.length));
        if (firstOk >= 0 && read.lines[firstOk].curve.kind !== "y") walkIdx = firstOk;
      }
      if (walkIdx >= 0 && place) {
        const pts = drawn[walkIdx].flat();
        const step = along > 0 ? 1 : -1;
        let idx = trace.current?.line === walkIdx && trace.current.len === pts.length ? trace.current.pt : -1;
        if (idx < 0) {
          if (hover) {
            let bestD = Infinity;
            for (let k = 0; k < pts.length; k++) {
              const p = toPx(pts[k]);
              const d = Math.hypot(p[0] - hover[0], p[1] - hover[1]);
              if (d < bestD) { bestD = d; idx = k; }
            }
          } else {
            idx = step > 0 ? 0 : pts.length - 1;
          }
        }
        const startPx = toPx(pts[idx]);
        const need = e.shiftKey ? 24 : 8;
        let next = idx;
        while (next + step >= 0 && next + step < pts.length) {
          next += step;
          const p = toPx(pts[next]);
          if (Math.hypot(p[0] - startPx[0], p[1] - startPx[1]) >= need) break;
        }
        trace.current = { line: walkIdx, pt: next, len: pts.length };
        setHover(toPx(pts[next]));
      } else {
        setHover(([x, y] = [width / 2, height / 2]) => [Math.max(0, Math.min(width, x + along)), y]);
      }
    }
    else if (e.key === "+" || e.key === "=") show(zoomAt(frame, 0.75));
    else if (e.key === "-") show(zoomAt(frame, 1 / 0.75));
    else if (e.key === "0") show(null);
    else return;
    e.preventDefault();
  }

  const at = hover && place ? place.backX(hover[0]) : null;
  const readings = !hover || !place ? [] : read.lines.flatMap((l, i): { i: number; kind: string; x: number; y: number }[] => {
    const { curve: { kind, start, end }, f } = l;
    if (!f) return [];
    if (kind === "y") {
      if (at! < (start ?? -Infinity) || at! > (end ?? Infinity)) return [];
      const y = f.at({ ...values, x: at! });
      return Number.isFinite(y) ? [{ i, kind, x: at!, y }] : [];
    }
    const hit = closestOn(drawn[i] ?? [], hover, toPx);
    return hit && hit.dist < 28 ? [{ i, kind, x: hit.world[0], y: hit.world[1] }] : [];
  });

  const bad = troubles(read);
  if (!streaming && read.lines.every((l) => l.bad)) throw new CannotDraw(bad.join("; ") || "it has no curves");
  if (!streaming && first && !drawable(first)) throw new CannotDraw("its range is too large or too small");
  if (!streaming && place && !seen && !Object.keys(moved).length && drawn.every((pieces) => !pieces.length)) throw new CannotDraw("none of the curves have real values in this range");

  const xStep = frame ? (frame.x1 - frame.x0) / Math.max(1, width) : undefined;
  const yStep = frame ? (frame.y1 - frame.y0) / Math.max(1, height) : undefined;
  const placedMarks = (() => {
    if (!place) return [];
    const put = tagPlacer(width, height);
    return marks.flatMap((m): { m: typeof m; x: number; y: number; at: XY; anchor: "start" | "middle" | "end" }[] => {
      const [x, y] = [place.x(m.x), place.y(m.y)];
      if (!Number.isFinite(x) || !Number.isFinite(y)) return [];
      if (m.kind === "area") {
        const { kind } = m.line!.curve;
        const mid = (m.x + m.to!) / 2;
        const [cx, cy] = kind === "y" ? [mid, m.line!.f!.at({ ...values, x: mid })] : posAt(m.line!, values, mid);
        const middle: XY = [place.x(kind === "polar" ? cx / 2 : cx), place.y(Number.isFinite(cy) ? cy / 2 : 0) + 5];
        if (!Number.isFinite(middle[0]) || !Number.isFinite(middle[1])) return [];
        return [{ m, x, y, at: put(middle, m.text, [[0, 0], [0, -18], [0, 18]]), anchor: "middle" as const }];
      }
      if (m.kind === "horizontal") return [{ m, x, y, at: put([width - 8, y - 7], m.text, [[0, 0], [0, 24]], "end"), anchor: "end" as const }];
      const left = x > width / 2 && x + measure(m.text, 600) + 18 > width;
      const [side, anchor] = left ? [-10, "end" as const] : [10, "start" as const];
      const nudges: XY[] = m.kind === "vertical" ? [[side, 0], [side, -20]] : [[side, -11], [side, 17], [side, -28], [side, 34]];
      return [{ m, x, y, at: put(m.kind === "vertical" ? [x, height - 12] : [x, y], m.text, nudges, anchor), anchor }];
    });
  })();

  /** Takes what was typed for a slider: a number, or something that comes to one, such as pi/2. */
  function take(s: { name: string; min: number; max: number }, text: string) {
    try {
      const typed = readFormula(text, []).at({});
      if (!Number.isFinite(typed)) throw new BadFormula("it has no value");
      setMoved((m) => ({ ...m, [s.name]: Math.min(s.max, Math.max(s.min, typed)) }));
      setEditing(null);
    } catch (e) {
      if (!(e instanceof BadFormula)) throw e;
      setEditing({ name: s.name, text, wrong: e.message });
    }
  }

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
          <svg ref={view.svg} className={`picture plane${live ? " plane-live" : ""}`} width={width} height={height} tabIndex={0} role="img"
            aria-label={`${spec.title}. Arrow keys pan, plus and minus zoom, comma and period trace.`}
            onKeyDown={onKey} onPointerDown={view.down} onPointerMove={onMove} onPointerUp={onUp}
            onPointerLeave={(e) => { view.leave(e); setHover(undefined); trace.current = null; }} onPointerCancel={view.up}>
            {marks.filter((m) => m.kind === "area" && m.areaValid).map((m) => {
              const c = m.line!.curve;
              const [a, b] = [Math.max(Math.min(m.x, m.to!), c.start ?? -Infinity), Math.min(Math.max(m.x, m.to!), c.end ?? Infinity)];
              if (a >= b) return null;
              const pieces = piecesOf({ ...m.line!, curve: { ...c, start: a, end: b } }, values, { ...frame!, x0: a, x1: b }, 200);
              const d = c.kind === "polar"
                ? pieces.map((p) => `M${px([0, 0])}L${p.map(px).join("L")}Z`).join("")
                : pieces.map((p) => `M${px([p[0][0], 0])}L${p.map(px).join("L")}L${px([p.at(-1)![0], 0])}Z`).join("");
              return <path key={m.name} d={d} fill={colorOf(m.line)} opacity={0.18 * fade(m.name)} />;
            })}
            <Grid place={place} />
            {drawn.map((pieces, i) => <path key={i} className={read.lines[i].curve.dashed ? "plot-line" : "plot-line plot-solid"} d={path(pieces)} pathLength={read.lines[i].curve.dashed ? undefined : 1} stroke={color(i)} strokeDasharray={read.lines[i].curve.dashed ? "7 6" : undefined}
              strokeWidth={picked.includes(read.lines[i].name) ? 4.5 : 2.5} opacity={fade(read.lines[i].name)} />)}
            <Numbers place={place} xLabel={spec.x_label} yLabel={spec.y_label} />
            {placedMarks.map(({ m, x, y, at: [tx, ty], anchor }) => {
              if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
              if (m.kind === "area") return <Tag key={m.name} x={tx} y={ty} anchor={anchor}>{m.text}</Tag>;
              if (m.kind === "vertical") return <g key={m.name} opacity={fade(m.name)}><line className="plot-level" x1={x} x2={x} y1={0} y2={height} /><Tag x={tx} y={ty} anchor={anchor}>{m.text}</Tag></g>;
              if (m.kind === "horizontal") return <g key={m.name} opacity={fade(m.name)}><line className="plot-level" x1={0} x2={width} y1={y} y2={y} /><Tag x={tx} y={ty} anchor={anchor}>{m.text}</Tag></g>;
              const [sx, sy] = m.dir ? [(m.dir[0] / (frame!.x1 - frame!.x0)) * width, -(m.dir[1] / (frame!.y1 - frame!.y0)) * height] : [0, 0];
              const slen = Math.hypot(sx, sy);
              const reach = Math.min(width * 0.22, 140);
              const [ux, uy] = slen > 0 ? [(sx / slen) * reach, (sy / slen) * reach] : [0, 0];
              return (
                <g key={m.name} opacity={fade(m.name)}>
                  {m.dir && slen > 0 && <line className="plot-tangent" x1={x - ux} x2={x + ux} y1={y - uy} y2={y + uy} />}
                  <circle className="plot-dot" cx={x} cy={y} r={picked.includes(m.name) ? 7 : 5} fill={colorOf(m.line)} />
                  <Tag x={tx} y={ty} anchor={anchor}>{m.text}</Tag>
                </g>
              );
            })}
            {hover && readings.length > 0 && <g className="plot-here">
              {readings.some((r) => r.kind === "y") && <line x1={place.x(at!)} x2={place.x(at!)} y1={0} y2={height} />}
              {readings.map((r) => <circle key={r.i} cx={place.x(r.x)} cy={place.y(r.y)} r={4} fill={color(r.i)} />)}
            </g>}
          </svg>
        )}
        <p className="plot-readout" aria-live="polite">{readings.length > 0 && (readings.every((r) => r.kind === "y")
          ? <>x {plainNumber(at!, xStep)}{readings.map((r) => <span key={r.i} style={{ borderColor: color(r.i) }}>{plainNumber(r.y, yStep)}</span>)}</>
          : <>{readings.map((r) => <span key={r.i} style={{ borderColor: color(r.i) }}>({plainNumber(r.x, xStep)}, {plainNumber(r.y, yStep)})</span>)}</>)}</p>
        <p className="plane-zoom">
          <button type="button" className="link" aria-label="Closer, zoom in" onClick={() => frame && show(zoomAt(frame, 0.6))}>Closer</button>
          <button type="button" className="link" aria-label="Further, zoom out" onClick={() => frame && show(zoomAt(frame, 1 / 0.6))}>Further</button>
          {(seen || Object.keys(moved).length > 0) && <button type="button" className="link" onClick={() => { show(null); setMoved({}); setPlaying(null); }}>Reset</button>}
        </p>
      </div>
      {read.sliders.length > 0 && (
        <div className="plot-sliders">
          {read.sliders.map((s) => (
            <div key={s.name}>
              <span>
                <i dangerouslySetInnerHTML={tex(s.name)} />{s.label && ` ${s.label}`}
                {!s.bad && <button type="button" className="link" aria-label={`${playing === s.name ? "Pause" : "Play"} ${s.name}`} onClick={() => setPlaying(playing === s.name ? null : s.name)}>{playing === s.name ? "Pause" : "Play"}</button>}
                <b>{editing?.name === s.name
                  ? <input type="text" className="plot-number" autoFocus aria-label={`Value of ${s.name}`} aria-invalid={!!editing.wrong} value={editing.text}
                      onChange={(e) => setEditing({ name: s.name, text: e.target.value })} onBlur={(e) => take(s, e.currentTarget.value)}
                      onKeyDown={(e) => { if (e.key === "Enter") take(s, e.currentTarget.value); else if (e.key === "Escape") setEditing(null); }} />
                  : <button type="button" className="link" disabled={s.bad} aria-label={`${plainNumber(values[s.name])}, change ${s.name}`} onClick={() => { setPlaying(null); setEditing({ name: s.name, text: String(values[s.name]) }); }}>{plainNumber(values[s.name])}</button>}</b>
              </span>
              <input type="range" aria-label={s.label ?? s.name} min={s.min} max={s.max} step={s.step > 0 ? s.step : "any"} disabled={s.bad} value={values[s.name]}
                onChange={(e) => { setPlaying(null); setMoved((m) => ({ ...m, [s.name]: Number(e.target.value) })); }} />
              {editing?.name === s.name && editing.wrong && <span className="problem" role="alert">{editing.wrong}</span>}
            </div>
          ))}
        </div>
      )}
      {!streaming && (bad.length > 0 || (place && drawn.every((p) => !p.length))) && <p className="problem" role="status">{bad.length > 0 ? `Couldn't draw ${bad.join("; ")}.` : "No values in this range."}</p>}
      {!streaming && <PickList parts={partsOf(spec)} label={spec.title} spec={spec} />}
    </div>
  );
}
