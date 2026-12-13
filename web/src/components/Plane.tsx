import type { PointerEvent, ReactNode } from "react";
import { marksAlong, type Frame } from "./plane-math.ts";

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
  return (
    <g>
      {xs.map((t, i) => <line key={i} className="plane-grid" x1={place.x(t.at)} x2={place.x(t.at)} y1={0} y2={height} />)}
      {ys.map((t, i) => <line key={i} className="plane-grid" x1={0} x2={width} y1={place.y(t.at)} y2={place.y(t.at)} />)}
      <line className="plane-axis" x1={0} x2={width} y1={ay} y2={ay} /><line className="plane-axis" x1={ax} x2={ax} y1={0} y2={height} />
    </g>
  );
}
/** The numbers go on top of the curves, so they can always be read. */
export function Numbers({ place, xLabel, yLabel }: { place: Place; xLabel?: string | null; yLabel?: string | null }) {
  const { width, height } = place;
  const { xs, ys, ax, ay } = axesOf(place);
  const low = ay > height - 22;     // no room for the numbers under the axis
  const near = ax < 34;             // or to the left of the other one
  return (
    <g className="plane-axes">
      {xs.map((t, i) => { const at = place.x(t.at); return Math.abs(at - ax) > 14 && at > 12 && at < width - 12 && <text key={i} x={at} y={low ? ay - 7 : ay + 17} textAnchor="middle">{t.text}</text>; })}
      {ys.map((t, i) => { const at = place.y(t.at); return Math.abs(at - ay) > 12 && at > 12 && at < height - 8 && <text key={i} x={near ? ax + 7 : ax - 7} y={at + 4} textAnchor={near ? "start" : "end"}>{t.text}</text>; })}
      {xLabel && <text className="plane-name" x={width - 4} y={low ? ay - 24 : ay - 8} textAnchor="end">{xLabel}</text>}
      {yLabel && <text className="plane-name" x={ax > width - 90 ? ax - 9 : ax + 9} y={15} textAnchor={ax > width - 90 ? "end" : "start"}>{yLabel}</text>}
    </g>
  );
}

/** Text that stays readable on top of lines. */
export const Tag = ({ x, y, anchor = "start", className, children }: { x: number; y: number; anchor?: "start" | "middle" | "end"; className?: string; children: ReactNode }) =>
  <text className={`plane-tag${className ? ` ${className}` : ""}`} x={x} y={y} textAnchor={anchor}>{children}</text>;
