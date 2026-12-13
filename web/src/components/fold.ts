import type { ECharts, EChartsCoreOption } from "echarts/core";
import { CURVE, MS, still } from "../motion.ts";
import type { BarChart } from "../visual-spec.gen.ts";
import { barWidth, isSideways } from "./bar-chart-option.ts";

const DOT = 8;

const at = (chart: ECharts, point: [number, number]) => chart.convertToPixel({ gridIndex: 0 }, point) as [number, number];

function put(box: HTMLElement, el: HTMLElement | SVGElement, frames: Keyframe[], duration: number, easing: string) {
  el.classList.add("fold");
  el.setAttribute("aria-hidden", "true");
  box.append(el);
  el.animate(frames, { duration, easing, fill: "forwards" }).onfinish = () => el.remove();
}

/** Bars are about to become a line. Call it now, and what it gives back once the line is there: each bar folds up into its point. */
export function foldBars(chart: ECharts, box: HTMLElement, spec: BarChart, option: EChartsCoreOption): () => void {
  if (still()) return () => {};
  const sideways = isSideways(spec, chart.getWidth());
  const n = spec.bars.length;
  const on = (i: number, v: number) => at(chart, sideways ? [v, i] : [i, v]);
  const slot = n > 1 ? Math.abs(on(1, 0)[sideways ? 1 : 0] - on(0, 0)[sideways ? 1 : 0]) : chart.getWidth();
  const thick = barWidth(slot, n, sideways);
  const series = (option.series as { data: (number | { itemStyle?: { color?: string } })[] }[])[0];
  const color = (option.color as string[])[0];
  const bars = spec.bars.map((b, i) => {
    const [tip, foot] = [on(i, b.value), on(i, 0)];
    const own = series.data[i];
    return {
      left: sideways ? Math.min(tip[0], foot[0]) : tip[0] - thick / 2, top: sideways ? tip[1] - thick / 2 : Math.min(tip[1], foot[1]),
      width: sideways ? Math.abs(tip[0] - foot[0]) : thick, height: sideways ? thick : Math.abs(tip[1] - foot[1]),
      color: typeof own === "object" ? own.itemStyle?.color ?? color : color,
    };
  });
  return () => bars.forEach(({ color: from, ...r }, i) => {
    const [x, y] = at(chart, [i, spec.bars[i].value]);
    put(box, document.createElement("i"), [
      { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`, borderRadius: "3px", backgroundColor: from, opacity: 1 },
      { opacity: 1, offset: 0.85 },
      { left: `${x - DOT / 2}px`, top: `${y - DOT / 2}px`, width: `${DOT}px`, height: `${DOT}px`, borderRadius: "4px", backgroundColor: color, opacity: 0 },
    ], MS.morph, CURVE.move);
  });
}

/** A line is about to become bars: it stays a moment and fades while they grow up to it. Only the line, as its axis may differ a little. */
export function fadeLine(box: HTMLElement, option: EChartsCoreOption) {
  if (still()) return;
  const copy = box.querySelector("svg")!.cloneNode(true) as SVGElement;
  const color = (option.color as string[])[0].toLowerCase();
  for (const el of copy.querySelectorAll("text, path:not(defs *)")) if (![el.getAttribute("stroke"), el.getAttribute("fill")].some((c) => c?.toLowerCase() === color)) el.remove();
  put(box, copy, [{ opacity: 1 }, { opacity: 0 }], MS.morph, CURVE.in);
}
