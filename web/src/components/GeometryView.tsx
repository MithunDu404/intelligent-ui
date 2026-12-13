import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { partsOf } from "../edit-spec.ts";
import { CannotDraw, shapeNames } from "../kinds.ts";
import { keep, recall } from "../motion.ts";
import { usePicking } from "../pick.ts";
import { PickList } from "../PickList.tsx";
import { useWidth } from "../use-width.ts";
import type { Geometry } from "../visual-spec.gen.ts";
import { Grid, Numbers, Tag, placeIn } from "./Plane.tsx";
import { drawable, squared, type Frame, type XY } from "./plane-math.ts";
import { NEEDS, angleAt, canDrag, far, measureOf, solve, type Spots } from "./geometry.ts";

const CORNER = 26;    // px: how far out the arc of an angle is
const FAR = 4000;
const MOVED = 4;
const unit = ([x, y]: XY): XY => { const d = Math.hypot(x, y) || 1; return [x / d, y / d]; };

/** Everything there is at the start, with room around it. It stays still while a point is dragged. */
function frameOf(spec: Geometry, spots: Spots, width: number): { frame: Frame; height: number } {
  const all: XY[] = [...spots.values()];
  for (const s of spec.shapes) {
    const [o, p] = s.points.map((n) => spots.get(n));
    if (s.kind === "circle" && o && p) { const r = far(o, p); all.push([o[0] - r, o[1] - r], [o[0] + r, o[1] + r]); }
  }
  if (spec.axes) all.push([0, 0]);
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
  const { spots, lost } = useMemo(() => solve(spec, dragged), [spec, dragged]);
  const first = useMemo(() => (width && spec.points.length ? frameOf(spec, solve(spec, new Map()).spots, width) : null), [spec, width]);
  const place = first && placeIn(first.frame, width, first.height);
  const names = shapeNames(spec);
  const on = picked.length ? picked : marked;
  const fade = (name: string) => (on.length && !on.includes(name) ? 0.28 : 1);
  const press = useRef<{ name: string; x: number; y: number; drag: boolean } | null>(null);
  const svg = useRef<SVGSVGElement>(null);

  const px = ([x, y]: XY): XY => [place!.x(x), place!.y(y)];
  const inside = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v));
  const put = (name: string, [x, y]: XY) => {
    const f = first!.frame;
    setDragged((was) => new Map(was).set(name, [inside(x, f.x0, f.x1), inside(y, f.y0, f.y1)]));
  };
  function onDown(e: PointerEvent<SVGGElement>, name: string) {
    press.current = { name, x: e.clientX, y: e.clientY, drag: false };
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function onMove(e: PointerEvent<SVGGElement>, free: boolean) {
    const from = press.current;
    if (!from || !free || (!from.drag && Math.hypot(e.clientX - from.x, e.clientY - from.y) < MOVED)) return;
    from.drag = true;
    const r = svg.current!.getBoundingClientRect();
    put(from.name, [place!.backX(e.clientX - r.left), place!.backY(e.clientY - r.top)]);
  }
  function onUp(e: PointerEvent<SVGGElement>) {
    const from = press.current;
    press.current = null;
    if (from && !from.drag) toggle?.(from.name, e.shiftKey);
  }
  function onKey(e: KeyboardEvent, name: string) {
    const way = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
    if (!way) return;
    e.preventDefault();
    const [x, y] = spots.get(name)!;
    const step = ((first!.frame.x1 - first!.frame.x0) / 100) * (e.shiftKey ? 5 : 1);
    put(name, [x + way[0] * step, y + way[1] * step]);
  }

  const middle: XY = [[...spots.values()].reduce((n, p) => n + p[0], 0) / spots.size, [...spots.values()].reduce((n, p) => n + p[1], 0) / spots.size];
  const shapes = spec.shapes.flatMap((s, i) => {
    const ps = s.points.map((n) => spots.get(n));
    return ps.length >= NEEDS[s.kind] && ps.every(Boolean) ? [{ ...s, name: names[i], ps: ps as XY[] }] : [];
  });
  const broken = names.filter((n, i) => spec.shapes[i].points.length < NEEDS[spec.shapes[i].kind] || spec.shapes[i].points.some((p) => !spec.points.some((q) => q.name === p)));
  const textOf = (s: (typeof shapes)[number]) => [s.label, s.measure && measureOf(s.kind, s.ps)].filter(Boolean).join(" = ");
  if (!streaming && !spec.points.length) throw new CannotDraw("it has no points");
  if (!streaming && first && !drawable(first.frame)) throw new CannotDraw("its points are too far apart or too close together");
  const free = spec.points.some((p) => canDrag(p.rule));

  return (
    <div className="geometry" role="group" aria-label={spec.title}>
      <div ref={ref} className="plane-box">
        {place && (
          <svg ref={svg} className="picture plane geometry-svg" width={width} height={first.height}>
            {spec.axes && <><Grid place={place} /><Numbers place={place} /></>}
            {[...shapes].sort((a, b) => Number(b.kind === "polygon") - Number(a.kind === "polygon")).map((s) => {
              const ps = s.ps.map(px);
              const look = { className: `geo-${s.kind}${picked.includes(s.name) ? " geo-on" : ""}`, strokeDasharray: s.dashed ? "6 6" : undefined };
              const pick = { onClick: (e: { shiftKey: boolean }) => toggle?.(s.name, e.shiftKey), opacity: fade(s.name), className: toggle ? "geo-pick" : undefined };
              const words = textOf(s);
              const [a, b] = ps;
              if (s.kind === "polygon") {
                const at = ps.reduce((n, p) => [n[0] + p[0] / ps.length, n[1] + p[1] / ps.length] as XY, [0, 0] as XY);
                return <g key={s.name} {...pick}><polygon {...look} points={ps.map((p) => p.join(",")).join(" ")} />{words && <Tag x={at[0]} y={at[1] + 5} anchor="middle">{words}</Tag>}</g>;
              }
              if (s.kind === "circle") {
                const r = far(a, b);
                return <g key={s.name} {...pick}><circle {...look} cx={a[0]} cy={a[1]} r={r} />{words && <Tag x={a[0]} y={a[1] - r - 8} anchor="middle">{s.measure ? `${s.label ?? "radius"} = ${measureOf("circle", s.ps)}` : words}</Tag>}</g>;
              }
              if (s.kind === "angle") {
                const c = ps[2];
                const [u, v] = [unit([a[0] - b[0], a[1] - b[1]]), unit([c[0] - b[0], c[1] - b[1]])];
                const right = Math.abs(angleAt(s.ps[0], s.ps[1], s.ps[2]) - 90) < 0.05;
                const spot = (w: XY, d: number): XY => [b[0] + w[0] * d, b[1] + w[1] * d];
                const [p, q] = right ? [spot(u, 15), spot(v, 15)] : [spot(u, CORNER), spot(v, CORNER)];
                const sweep = u[0] * v[1] - u[1] * v[0] > 0 ? 1 : 0;
                const to = unit([u[0] + v[0], u[1] + v[1]]);
                const text = spot(to, right ? 34 : 46);
                return <g key={s.name} {...pick}><path {...look} d={right ? `M${p}L${[p[0] + q[0] - b[0], p[1] + q[1] - b[1]]}L${q}` : `M${p}A${CORNER} ${CORNER} 0 0 ${sweep} ${q}`} />{words && <Tag x={text[0]} y={text[1] + 5} anchor="middle">{words}</Tag>}</g>;
              }
              const d = unit([b[0] - a[0], b[1] - a[1]]);
              const start: XY = s.kind === "line" ? [a[0] - d[0] * FAR, a[1] - d[1] * FAR] : a;
              const end: XY = s.kind === "line" || s.kind === "ray" ? [a[0] + d[0] * FAR, a[1] + d[1] * FAR] : b;
              const away = unit([(a[0] + b[0]) / 2 - px(middle)[0], (a[1] + b[1]) / 2 - px(middle)[1]]);
              const side = away[0] * -d[1] + away[1] * d[0] >= 0 ? 1 : -1;
              const text: XY = [(a[0] + b[0]) / 2 - d[1] * 18 * side, (a[1] + b[1]) / 2 + d[0] * 18 * side];
              return (
                <g key={s.name} {...pick}>
                  <line className="geo-hit" x1={start[0]} y1={start[1]} x2={end[0]} y2={end[1]} /><line {...look} x1={start[0]} y1={start[1]} x2={end[0]} y2={end[1]} />
                  {s.kind === "arrow" && <path className="geo-head" d={`M${b}L${[b[0] - d[0] * 13 - d[1] * 6, b[1] - d[1] * 13 + d[0] * 6]}L${[b[0] - d[0] * 13 + d[1] * 6, b[1] - d[1] * 13 - d[0] * 6]}Z`} />}
                  {words && <Tag x={text[0]} y={text[1] + 5} anchor="middle">{words}</Tag>}
                </g>
              );
            })}
            {spec.points.map((p) => {
              const at = spots.get(p.name);
              if (!at) return null;
              const [x, y] = px(at);
              const drag = canDrag(p.rule);
              const out = unit([x - px(middle)[0], y - px(middle)[1]]);
              const still = Math.hypot(x - px(middle)[0], y - px(middle)[1]) < 4;
              return (
                <g key={p.name} className={`geo-point${drag ? " geo-free" : ""}${picked.includes(p.name) ? " geo-on" : ""}`} opacity={fade(p.name)} onPointerDown={(e) => onDown(e, p.name)} onPointerMove={(e) => onMove(e, drag)} onPointerUp={onUp}
                  onPointerCancel={() => { press.current = null; }} {...(drag && { tabIndex: 0, role: "button", "aria-label": `Point ${p.name}. Arrow keys move it`, onKeyDown: (e: KeyboardEvent) => onKey(e, p.name) })}>
                  <circle className="geo-hit-dot" cx={x} cy={y} r={20} />
                  <circle className="geo-dot" cx={x} cy={y} r={drag ? 7 : 4} />
                  <Tag x={x + (still ? 12 : out[0] * 18)} y={y + 5 + (still ? -10 : out[1] * 18)} anchor="middle" className="geo-name">{p.name}</Tag>
                </g>
              );
            })}
          </svg>
        )}
        {(free || dragged.size > 0) && !streaming && <p className="plane-zoom">{dragged.size ? <button type="button" className="link" onClick={() => setDragged(new Map())}>Reset</button> : <span className="quiet">Drag a round point</span>}</p>}
      </div>
      {spec.note && <p className="geometry-note">{spec.note}</p>}
      {(lost.length > 0 || broken.length > 0) && !streaming && <p className="problem" role="status">{[lost.length && `${lost.join(", ")} can't follow ${lost.length === 1 ? "its" : "their"} rule`, broken.length && `${broken.join(", ")} can't be drawn`].filter(Boolean).join(". ")}.</p>}
      {!streaming && <PickList parts={partsOf(spec)} label={spec.title} spec={spec} />}
    </div>
  );
}
