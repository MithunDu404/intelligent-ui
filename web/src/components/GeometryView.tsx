import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { partsOf } from "../edit-spec.ts";
import { CannotDraw, shapeNames } from "../kinds.ts";
import { keep, recall } from "../motion.ts";
import { usePicking } from "../pick.ts";
import { PickList } from "../PickList.tsx";
import { useWidth } from "../use-width.ts";
import type { Geometry } from "../visual-spec.gen.ts";
import { Grid, Numbers, Tag, placeIn, tagPlacer, useView } from "./Plane.tsx";
import { drawable, niceStep, plainNumber, squared, zoomAt, type Frame, type XY } from "./plane-math.ts";
import { NEEDS, angleAt, canDrag, far, measureOf, solve, type Spots } from "./geometry.ts";

const CORNER = 26;    // px: how far out the arc of an angle is
const FAR = 4000;
const MOVED = 4;
const AROUND: XY[] = [[0, 0], [0, -18], [0, 18], [18, 0], [-18, 0]];
const unit = ([x, y]: XY): XY => { const d = Math.hypot(x, y) || 1; return [x / d, y / d]; };
const fmt = (n: number) => plainNumber(Math.abs(n) < 1e-9 ? 0 : Number(n.toFixed(2)));

/** Everything there is at the start, with room around it. It stays still while a point is dragged. */
function frameOf(spec: Geometry, spots: Spots, width: number): { frame: Frame; height: number } | null {
  const all: XY[] = [...spots.values()].filter((p) => p.every(Number.isFinite));
  for (const s of spec.shapes) {
    const [o, p] = (s.points ?? []).map((n) => spots.get(n));
    if (s.kind === "circle" && o && p && o.every(Number.isFinite) && p.every(Number.isFinite)) {
      const r = far(o, p);
      all.push([o[0] - r, o[1] - r], [o[0] + r, o[1] + r]);
    }
  }
  if (spec.axes) all.push([0, 0]);
  if (!all.length) return null;
  const [xs, ys] = [all.map((p) => p[0]), all.map((p) => p[1])];
  const [w, h] = [Math.max(...xs) - Math.min(...xs) || 2, Math.max(...ys) - Math.min(...ys) || 2];
  const room = Math.max(w, h) * 0.14;
  const frame = { x0: Math.min(...xs) - room, x1: Math.max(...xs) + room, y0: Math.min(...ys) - room, y1: Math.max(...ys) + room };
  const height = Math.round(Math.min(460, Math.max(260, (width * (h + 2 * room)) / (w + 2 * room))));
  return { frame: squared(frame, width, height), height };
}

/** Points, lines and circles that keep their rules while a point is dragged. */
export default function GeometryView({ spec, streaming }: { spec: Geometry; streaming: boolean }) {
  const { ref, width } = useWidth();
  const { id, picked, marked, toggle } = usePicking();
  const [dragged, setDragged] = useState<Spots>(() => recall<Spots>(`geometry-${id}`) ?? new Map());
  const latest = useRef(dragged);
  latest.current = dragged;
  useEffect(() => () => { if (latest.current.size) keep(`geometry-${id}`, latest.current); }, [id]);

  const { spots, lost, parallel } = useMemo(() => solve(spec, dragged), [spec, dragged]);
  const first = useMemo(() => (width && spec.points.length ? frameOf(spec, solve(spec, new Map()).spots, width) : null), [spec, width]);
  const view = useView(`geometry-seen-${id}`, spec, first?.frame ?? null, width, first?.height ?? 0, true);
  const { frame, seen, show } = view;
  const [snap, setSnap] = useState(false);
  const [liveMsg, setLiveMsg] = useState("");
  const place = first && frame && drawable(frame) ? placeIn(frame, width, first.height) : null;
  const names = shapeNames(spec);
  const on = picked.length ? picked : marked;
  const fade = (name: string) => (on.length && !on.includes(name) ? 0.28 : 1);
  const press = useRef<{ name: string; x: number; y: number; drag: boolean } | null>(null);
  const px = ([x, y]: XY): XY => [place!.x(x), place!.y(y)];
  const inside = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v));
  const maybeSnap = (name: string, [x, y]: XY): XY => {
    if (!snap || !place || !frame) return [x, y];
    const pt = spec.points.find((q) => q.name === name);
    if (!pt || pt.rule !== "free") return [x, y];
    const [sx, sy] = [place.x(x), place.y(y)];
    let best: XY | null = null;
    let bestD = 12;
    for (const [other, at] of spots) {
      if (other === name) continue;
      const d = Math.hypot(place.x(at[0]) - sx, place.y(at[1]) - sy);
      if (d < bestD) { bestD = d; best = at; }
    }
    if (best) return best;
    const step = niceStep(frame.x1 - frame.x0, Math.max(3, Math.floor(width / 76)));
    return [Math.round(x / step) * step, Math.round(y / step) * step];
  };
  const put = (name: string, raw: XY, doSnap = false) => {
    const f = frame!;
    const [x, y] = doSnap ? maybeSnap(name, raw) : raw;
    const clamped: XY = [inside(x, f.x0, f.x1), inside(y, f.y0, f.y1)];
    setDragged((was) => new Map(was).set(name, clamped));
    setLiveMsg(`${name} at (${fmt(clamped[0])}, ${fmt(clamped[1])})`);
  };
  function onDown(e: PointerEvent<SVGGElement>, name: string, drag: boolean) {
    press.current = { name, x: e.clientX, y: e.clientY, drag: false };
    if (!drag) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function onMove(e: PointerEvent<SVGGElement>, free: boolean) {
    const from = press.current;
    if (!from || !free || (!from.drag && Math.hypot(e.clientX - from.x, e.clientY - from.y) < MOVED)) return;
    from.drag = true;
    const r = view.svg.current!.getBoundingClientRect();
    put(from.name, [place!.backX(e.clientX - r.left), place!.backY(e.clientY - r.top)], true);
  }
  function onUp(e: PointerEvent<SVGGElement>) {
    const from = press.current;
    press.current = null;
    if (from && !from.drag && Math.hypot(e.clientX - from.x, e.clientY - from.y) < MOVED) toggle?.(from.name, e.shiftKey);
  }
  function onKey(e: KeyboardEvent, name: string) {
    const way = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
    if (!way || !frame) return;
    e.preventDefault();
    const cur = spots.get(name)!;
    const step = ((frame.x1 - frame.x0) / 100) * (e.shiftKey ? 5 : 1);
    const pt = spec.points.find((q) => q.name === name);
    if (pt?.rule === "on_circle") {
      const o = spots.get(pt.of[0]);
      if (o) {
        const [dx, dy] = [cur[0] - o[0], cur[1] - o[1]];
        const r = Math.hypot(dx, dy);
        if (r > 1e-12) {
          const dTheta = Math.min(0.25, step / r);
          const proj = way[0] * (-dy / r) + way[1] * (dx / r);
          const sign = Math.abs(proj) > 0.1 ? (proj > 0 ? 1 : -1) : (way[0] + way[1] > 0 ? -1 : 1);
          const theta = Math.atan2(dy, dx) + sign * dTheta;
          put(name, [o[0] + r * Math.cos(theta), o[1] + r * Math.sin(theta)], false);
          return;
        }
      }
    }
    put(name, [cur[0] + way[0] * step, cur[1] + way[1] * step], false);
  }
  const count = spots.size || 1;
  const middle: XY = [[...spots.values()].reduce((n, p) => n + p[0], 0) / count, [...spots.values()].reduce((n, p) => n + p[1], 0) / count];
  const shapes = spec.shapes.flatMap((s, i) => {
    const ps = (s.points ?? []).map((n) => spots.get(n));
    return ps.length >= NEEDS[s.kind] && ps.every(Boolean) ? [{ ...s, name: names[i], ps: ps as XY[] }] : [];
  });
  const broken = names.filter((n, i) => (spec.shapes[i].points ?? []).length < NEEDS[spec.shapes[i].kind] || (spec.shapes[i].points ?? []).some((p) => !spec.points.some((q) => q.name === p)));
  const textOf = (s: (typeof shapes)[number]) => [s.label, s.measure && measureOf(s.kind, s.ps)].filter(Boolean).join(" = ");
  if (!streaming && !spec.points.length) throw new CannotDraw("it has no points");
  if (!streaming && !spots.size) throw new CannotDraw("none of its points have usable positions");
  if (!streaming && first && !drawable(first.frame)) throw new CannotDraw("its points are too far apart or too close together");
  const free = spec.points.some((p) => canDrag(p.rule));

  const room = tagPlacer(width, first?.height ?? 0);
  const label = (at: XY, text: string, nudges = AROUND) => room(at, text, nudges);
  const onlyLost = lost.filter((n) => !parallel.includes(n));

  return (
    <div className="geometry" role="group" aria-label={spec.title}>
      <div ref={ref} className="plane-box">
        {place && first && (
          <svg ref={view.svg} className="picture plane" width={width} height={first.height}
            onPointerDown={view.down} onPointerMove={view.move} onPointerUp={(e) => { press.current = null; view.up(e); }}
            onPointerCancel={(e) => { press.current = null; view.up(e); }} onPointerLeave={view.leave}>
            {spec.axes && <><Grid place={place} /><Numbers place={place} /></>}
            {[...shapes].sort((a, b) => Number(b.kind === "polygon") - Number(a.kind === "polygon")).map((s) => {
              const ps = s.ps.map(px);
              if (ps.some((p) => !p.every(Number.isFinite))) return null;
              const look = { className: `geo-${s.kind}${picked.includes(s.name) ? " geo-on" : ""}`, strokeDasharray: s.dashed ? "6 6" : undefined };
              const words = textOf(s);
              const pick = { onClick: (e: { shiftKey: boolean }) => toggle?.(s.name, e.shiftKey), opacity: fade(s.name), className: toggle ? "geo-pick" : undefined };
              const [a, b] = ps;
              if (s.kind === "polygon") {
                const at = ps.reduce((n, p) => [n[0] + p[0] / ps.length, n[1] + p[1] / ps.length] as XY, [0, 0] as XY);
                const t = words ? label([at[0], at[1] + 5], words) : at;
                return <g key={s.name} {...pick}><polygon {...look} points={ps.map((p) => p.join(",")).join(" ")} />{words && <Tag x={t[0]} y={t[1]} anchor="middle">{words}</Tag>}</g>;
              }
              if (s.kind === "circle") {
                const r = far(a, b);
                if (!Number.isFinite(r) || r <= 0) return null;
                const text = s.measure ? `${s.label ?? "radius"} = ${measureOf("circle", s.ps)}` : words;
                const t = text ? label([a[0], a[1] - r - 8], text) : [a[0], a[1] - r - 8];
                return <g key={s.name} {...pick}><circle className="geo-hit" fill="none" cx={a[0]} cy={a[1]} r={r} /><circle {...look} cx={a[0]} cy={a[1]} r={r} />{text && <Tag x={t[0]} y={t[1]} anchor="middle">{text}</Tag>}</g>;
              }
              if (s.kind === "angle") {
                const c = ps[2];
                if (far(a, b) < 1e-6 || far(c, b) < 1e-6) return null;
                const [u, v] = [unit([a[0] - b[0], a[1] - b[1]]), unit([c[0] - b[0], c[1] - b[1]])];
                const right = Math.abs(angleAt(s.ps[0], s.ps[1], s.ps[2]) - 90) < 0.05;
                const spot = (w: XY, d: number): XY => [b[0] + w[0] * d, b[1] + w[1] * d];
                const [p, q] = right ? [spot(u, 15), spot(v, 15)] : [spot(u, CORNER), spot(v, CORNER)];
                const sweep = u[0] * v[1] - u[1] * v[0] > 0 ? 1 : 0;
                const sum = [u[0] + v[0], u[1] + v[1]] as XY;
                const to = Math.hypot(sum[0], sum[1]) < 1e-6 ? ([u[1], -u[0]] as XY) : unit(sum);
                const rawText = spot(to, right ? 34 : 46);
                const t = words ? label([rawText[0], rawText[1] + 5], words) : rawText;
                const arcD = right ? `M${p}L${[p[0] + q[0] - b[0], p[1] + q[1] - b[1]]}L${q}` : `M${p}A${CORNER} ${CORNER} 0 0 ${sweep} ${q}`;
                return <g key={s.name} {...pick}><path className="geo-hit" fill="none" d={arcD} /><path {...look} d={arcD} />{words && <Tag x={t[0]} y={t[1]} anchor="middle">{words}</Tag>}</g>;
              }
              const len = far(a, b);
              if (len < 1e-6) {
                if (s.kind !== "segment") return null;
                const t = words ? label([a[0], a[1] - 18], words) : a;
                return <g key={s.name} {...pick}>{words && <Tag x={t[0]} y={t[1]} anchor="middle">{words}</Tag>}</g>;
              }
              const d = unit([b[0] - a[0], b[1] - a[1]]);
              const start: XY = s.kind === "line" ? [a[0] - d[0] * FAR, a[1] - d[1] * FAR] : a;
              const end: XY = s.kind === "line" || s.kind === "ray" ? [a[0] + d[0] * FAR, a[1] + d[1] * FAR] : b;
              const away = unit([(a[0] + b[0]) / 2 - px(middle)[0], (a[1] + b[1]) / 2 - px(middle)[1]]);
              const side = away[0] * -d[1] + away[1] * d[0] >= 0 ? 1 : -1;
              const rawText: XY = [(a[0] + b[0]) / 2 - d[1] * 18 * side, (a[1] + b[1]) / 2 + d[0] * 18 * side];
              const t = words ? label([rawText[0], rawText[1] + 5], words, [[0, 0], [d[1] * 36 * side, -d[0] * 36 * side], [0, -16], [0, 16]]) : rawText;
              return (
                <g key={s.name} {...pick}>
                  <line className="geo-hit" x1={start[0]} y1={start[1]} x2={end[0]} y2={end[1]} /><line {...look} x1={start[0]} y1={start[1]} x2={end[0]} y2={end[1]} />
                  {s.kind === "arrow" && <path className="geo-head" d={`M${b}L${[b[0] - d[0] * 13 - d[1] * 6, b[1] - d[1] * 13 + d[0] * 6]}L${[b[0] - d[0] * 13 + d[1] * 6, b[1] - d[1] * 13 - d[0] * 6]}Z`} />}
                  {words && <Tag x={t[0]} y={t[1]} anchor="middle">{words}</Tag>}
                </g>
              );
            })}
            {spec.points.map((p) => {
              const at = spots.get(p.name);
              if (!at || !at.every(Number.isFinite)) return null;
              const [x, y] = px(at);
              const drag = canDrag(p.rule);
              const out = unit([x - px(middle)[0], y - px(middle)[1]]);
              const still = Math.hypot(x - px(middle)[0], y - px(middle)[1]) < 4;
              const t = label([x + (still ? 12 : out[0] * 18), y + 5 + (still ? -10 : out[1] * 18)], p.name);
              const coord = `(${fmt(at[0])}, ${fmt(at[1])})`;
              return (
                <g key={p.name} className={`geo-point${drag ? " geo-free" : ""}${picked.includes(p.name) ? " geo-on" : ""}`} opacity={fade(p.name)}
                  onPointerDown={(e) => onDown(e, p.name, drag)} onPointerMove={(e) => onMove(e, drag)} onPointerUp={onUp}
                  onPointerCancel={() => { press.current = null; }}
                  {...(drag ? { tabIndex: 0, role: "button", "aria-label": `Point ${p.name} at ${coord}. Arrow keys move it`, onKeyDown: (e: KeyboardEvent) => onKey(e, p.name) } : {})}>
                  <circle className="geo-hit-dot" cx={x} cy={y} r={drag ? 22 : 20} />
                  <circle className="geo-dot" cx={x} cy={y} r={drag ? 7 : 4} />
                  <Tag x={t[0]} y={t[1]} anchor="middle" className="geo-name">{p.name}</Tag>
                </g>
              );
            })}
          </svg>
        )}
        <p className="sr-only" aria-live="polite">{liveMsg}</p>
        {!streaming && (
          <p className="plane-zoom">
            {free && <button type="button" className="link" aria-pressed={snap} onClick={() => setSnap((s) => !s)}>Snap</button>}
            <button type="button" className="link" aria-label="Closer, zoom in" onClick={() => frame && show(zoomAt(frame, 0.6))}>Closer</button>
            <button type="button" className="link" aria-label="Further, zoom out" onClick={() => frame && show(zoomAt(frame, 1 / 0.6))}>Further</button>
            {(dragged.size > 0 || seen) ? <button type="button" className="link" onClick={() => { setDragged(new Map()); show(null); }}>Reset</button>
              : free && <span className="quiet">Drag a round point</span>}
          </p>
        )}
      </div>
      {spec.note && <p className="geometry-note">{spec.note}</p>}
      {(onlyLost.length > 0 || parallel.length > 0 || broken.length > 0) && !streaming && (
        <p className="problem" role="status">
          {[onlyLost.length && `${onlyLost.join(", ")} can't follow ${onlyLost.length === 1 ? "its" : "their"} rule`,
            parallel.length && `${parallel.join(", ")}: lines are parallel and don't meet`,
            broken.length && `${broken.join(", ")} can't be drawn`].filter(Boolean).join(". ")}.
        </p>
      )}
      {!streaming && <PickList parts={partsOf(spec)} label={spec.title} spec={spec} />}
    </div>
  );
}
