import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { keep, recall } from "../motion.ts";
import { measure } from "../use-width.ts";
import { drawable, marksAlong, squared, zoomAt, type Frame, type XY } from "./plane-math.ts";

export interface Place { x: (v: number) => number; y: (v: number) => number; backX: (px: number) => number; backY: (px: number) => number; width: number; height: number; frame: Frame }
export function placeIn(frame: Frame, width: number, height: number): Place {
  const [w, h] = [frame.x1 - frame.x0, frame.y1 - frame.y0];
  return {
    x: (v) => ((v - frame.x0) / w) * width, y: (v) => height - ((v - frame.y0) / h) * height,
    backX: (px) => frame.x0 + (px / width) * w, backY: (px) => frame.y0 + ((height - px) / height) * h, width, height, frame,
  };
}
/** Where on the drawing a press was, in px. */
export function pointOn(e: PointerEvent): [number, number] {
  const r = e.currentTarget.getBoundingClientRect();
  return [e.clientX - r.left, e.clientY - r.top];
}
const inside = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v));

/** An axis that is out of sight stays at the edge. */
const axesOf = ({ frame, width, height, x, y }: Place) => ({
  xs: marksAlong(frame.x0, frame.x1, Math.max(3, Math.floor(width / 76))), ys: marksAlong(frame.y0, frame.y1, Math.max(3, Math.floor(height / 52))),
  ax: inside(x(0), 0, width), ay: inside(y(0), 0, height),
});
export function Grid({ place }: { place: Place }) {
  const { width, height } = place;
  const { xs, ys, ax, ay } = axesOf(place);
  if (!Number.isFinite(ax) || !Number.isFinite(ay)) return null;
  return (
    <g aria-hidden="true">
      {xs.map((t, i) => <line key={i} className="plane-grid" x1={place.x(t.at)} x2={place.x(t.at)} y1={0} y2={height} />)}
      {ys.map((t, i) => <line key={i} className="plane-grid" x1={0} x2={width} y1={place.y(t.at)} y2={place.y(t.at)} />)}
      <line className="plane-axis" x1={0} x2={width} y1={ay} y2={ay} /><line className="plane-axis" x1={ax} x2={ax} y1={0} y2={height} />
    </g>
  );
}
const labelWidth = (text: string) => measure(text, 500, 13);
/** The numbers go on top of the curves, so they can always be read. */
export function Numbers({ place, xLabel, yLabel }: { place: Place; xLabel?: string | null; yLabel?: string | null }) {
  const { width, height } = place;
  const { xs, ys, ax, ay } = axesOf(place);
  if (!Number.isFinite(ax) || !Number.isFinite(ay)) return null;
  const low = ay > height - 22;     // no room for the numbers under the axis
  const need = Math.max(34, ...ys.map((t) => labelWidth(t.text) + 12));
  const near = ax < need;           // or to the left of the other one
  return (
    <g className="plane-axes" aria-hidden="true">
      {xs.map((t, i) => { const at = place.x(t.at); const half = labelWidth(t.text) / 2 + 4; return Math.abs(at - ax) > 14 && at > half && at < width - half && !(near && at + half > ax && at - half < ax + need) && <text key={i} x={at} y={low ? ay - 7 : ay + 17} textAnchor="middle">{t.text}</text>; })}
      {ys.map((t, i) => { const at = place.y(t.at); return Math.abs(at - ay) > 12 && at > 12 && at < height - 8 && <text key={i} x={near ? ax + 7 : ax - 7} y={at + 4} textAnchor={near ? "start" : "end"}>{t.text}</text>; })}
      {xLabel && <text className="plane-name" x={width - 4} y={low ? ay - 24 : ay - 8} textAnchor="end">{xLabel}</text>}
      {yLabel && <text className="plane-name" x={ax > width - 90 ? ax - 9 : ax + 9} y={15} textAnchor={ax > width - 90 ? "end" : "start"}>{yLabel}</text>}
    </g>
  );
}

const MOVED = 4;   // px before a press is a drag
const between = (f: Frame, rx: number, ry: number): XY => [f.x0 + rx * (f.x1 - f.x0), f.y0 + ry * (f.y1 - f.y0)];

/** What part of the plane is in view. It is dragged, pinched, or zoomed with Ctrl and the wheel. One finger moves it only sideways, because up and down scrolls the page. */
export function useView(key: string, spec: unknown, first: Frame | null, width: number, height: number, round: boolean) {
  const [own, setOwn] = useState(() => ({ spec, frame: recall<Frame>(key) ?? null }));
  const seen = own.spec === spec ? own.frame : null;
  const frame = seen ? (round ? squared(seen, width, height) : seen) : first;
  const show = (to: Frame | null) => { if (!to || drawable(to)) setOwn({ spec, frame: to }); };
  const now = useRef({ seen, frame, show });
  now.current = { seen, frame, show };
  useEffect(() => () => { if (now.current.seen) keep(key, now.current.seen); }, [key]);

  const svg = useRef<SVGSVGElement>(null);
  const ready = width > 0 && !!frame;
  useEffect(() => {
    const el = svg.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey) || !now.current.frame) return;
      e.preventDefault();
      const r = el.getBoundingClientRect();
      now.current.show(zoomAt(now.current.frame, Math.min(1.4, Math.max(0.7, Math.exp(e.deltaY * 0.002))), (e.clientX - r.left) / r.width, 1 - (e.clientY - r.top) / r.height));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [ready]);

  const fingers = useRef(new Map<number, XY>());
  const press = useRef<{ from: XY[]; frame: Frame; drag: boolean } | null>(null);
  return {
    svg, frame, seen, show,
    down(e: PointerEvent<SVGSVGElement>) {
      if (!frame) return;
      fingers.current.set(e.pointerId, pointOn(e));
      press.current = { from: [...fingers.current.values()], frame, drag: fingers.current.size > 1 };
    },
    /** True while the plane is being moved. */
    move(e: PointerEvent<SVGSVGElement>): boolean {
      const from = press.current;
      if (!from || !fingers.current.has(e.pointerId)) return false;
      const [x, y] = pointOn(e);
      fingers.current.set(e.pointerId, [x, y]);
      const [a, b] = from.from;
      const [w, h] = [from.frame.x1 - from.frame.x0, from.frame.y1 - from.frame.y0];
      if (b) {
        const [p, q] = [...fingers.current.values()];
        const by = Math.hypot(a[0] - b[0], a[1] - b[1]) / Math.max(8, Math.hypot(p[0] - q[0], p[1] - q[1]));
        const held = between(from.frame, (a[0] + b[0]) / 2 / width, 1 - (a[1] + b[1]) / 2 / height);   // stays between the two fingers
        const [rx, ry] = [(p[0] + q[0]) / 2 / width, 1 - (p[1] + q[1]) / 2 / height];
        show({ x0: held[0] - rx * w * by, x1: held[0] + (1 - rx) * w * by, y0: held[1] - ry * h * by, y1: held[1] + (1 - ry) * h * by });
        return true;
      }
      const finger = e.pointerType === "touch";
      const [dx, dy] = [a[0] - x, finger ? 0 : y - a[1]];
      if (!from.drag && Math.hypot(dx, dy) < MOVED) return false;
      if (!from.drag) e.currentTarget.setPointerCapture(e.pointerId);   // not sooner, or a shape below would never be clicked
      from.drag = true;
      show({ x0: from.frame.x0 + (dx / width) * w, x1: from.frame.x1 + (dx / width) * w, y0: from.frame.y0 + (dy / height) * h, y1: from.frame.y1 + (dy / height) * h });
      return true;
    },
    /** True when it was a press and not a drag. */
    up(e: PointerEvent<SVGSVGElement>): boolean {
      const pressed = !!press.current && !press.current.drag;
      fingers.current.delete(e.pointerId);
      if (!fingers.current.size || pressed) press.current = null;
      else if (frame) press.current = { from: [...fingers.current.values()], frame, drag: true };
      return pressed;
    },
    /** The mouse went away before it was let go. */
    leave(e: PointerEvent<SVGSVGElement>) {
      if (press.current?.drag) return;
      fingers.current.delete(e.pointerId);
      press.current = null;
    },
  };
}

type Anchor = "start" | "middle" | "end";
/** Finds room for words: the first of some places near a point where they are inside and cover no other words. */
export function tagPlacer(width: number, height: number) {
  const taken: { x0: number; x1: number; y0: number; y1: number }[] = [];
  return ([x, y]: XY, text: string, nudges: XY[], anchor: Anchor = "middle"): XY => {
    const wide = measure(text, 600) + 8;
    const boxes = nudges.map(([dx, dy]) => {
      const x0 = inside(x + dx - (anchor === "middle" ? wide / 2 : anchor === "end" ? wide : 0), 4, width - wide - 4);
      const base = inside(y + dy, 16, height - 8);
      return { x0, x1: x0 + wide, y0: base - 14, y1: base + 4 };
    });
    const box = boxes.find((b) => !taken.some((t) => b.x1 >= t.x0 && b.x0 <= t.x1 && b.y1 >= t.y0 && b.y0 <= t.y1)) ?? boxes[0];
    taken.push(box);
    return [anchor === "middle" ? box.x0 + wide / 2 : anchor === "end" ? box.x1 : box.x0, box.y0 + 14];
  };
}

/** Text that stays readable on top of lines. */
export const Tag = ({ x, y, anchor = "start", className, children }: { x: number; y: number; anchor?: "start" | "middle" | "end"; className?: string; children: ReactNode }) =>
  <text className={`plane-tag${className ? ` ${className}` : ""}`} x={x} y={y} textAnchor={anchor}>{children}</text>;
