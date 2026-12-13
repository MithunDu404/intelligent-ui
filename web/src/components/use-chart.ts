import { useLayoutEffect, useRef, useState } from "react";
import { init, type ECharts, type EChartsCoreOption } from "echarts/core";
import { fadeLine, foldBars } from "./fold.ts";
import { MS, keep, recall, still } from "../motion.ts";
import { usePicking } from "../pick.ts";
import type { BarChart, LineChart } from "../visual-spec.gen.ts";

interface Drawn { spec: BarChart | LineChart; option: EChartsCoreOption; width: number }

/** The parts of an option that ECharts would keep from an earlier one if the two were merged. */
const frameOf = ({ xAxis, yAxis, legend }: EChartsCoreOption) =>
  JSON.stringify([xAxis, yAxis, legend], (key, value: unknown) => (key === "data" || key === "min" || key === "max" ? undefined : value));

/** One ECharts instance in a box, redrawn when its option or its width changes. `onPress` gets clicks and taps anywhere on it, in pixels. */
export function useChart(spec: BarChart | LineChart, option: (width: number) => EChartsCoreOption, deps: unknown[], onPress?: (chart: ECharts, x: number, y: number, shift: boolean) => void) {
  const el = useRef<HTMLDivElement>(null);
  const chart = useRef<ECharts | null>(null);
  const [width, setWidth] = useState(0);
  const press = useRef(onPress);
  press.current = onPress;
  const { id, live } = usePicking();
  const last = useRef<Drawn | null>(null);
  useLayoutEffect(() => {
    const box = el.current!;
    chart.current = init(box, undefined, { renderer: "svg" });
    chart.current.getZr().on("click", (e) => { if (last.current) press.current?.(chart.current!, e.offsetX, e.offsetY, !!(e.event as unknown as MouseEvent).shiftKey); });
    setWidth(box.clientWidth);
    const ro = new ResizeObserver(() => {
      const now = chart.current;
      if (!now || (now.getWidth() === box.clientWidth && now.getHeight() === box.clientHeight)) return;
      now.resize();
      now.getZr().flush();
      setWidth(box.clientWidth);
    });
    ro.observe(box);
    return () => { ro.disconnect(); chart.current?.dispose(); if (last.current) keep(`chart-${id}`, last.current); last.current = null; };
  }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    if (!width) return;
    const full = option(width);
    // A tap picks the part and the bar below names its value, so on a touch screen the bubble would only cover things.
    const touch = matchMedia("(pointer: coarse)").matches && { tooltip: { show: false } };
    const moved = last.current || live ? undefined : recall<Drawn>(`chart-${id}`);
    if (moved) { chart.current!.setOption({ ...moved.option, animation: false }); chart.current!.getZr().flush(); }
    const was = last.current ?? moved;
    const turned = !!was && was.spec.component !== spec.component;
    const time = !was ? (live ? MS.data : 0) : turned ? MS.morph : was.spec !== spec || moved ? MS.data : was.width !== width ? 0 : MS.quick;
    // ECharts would turn one into the other by itself, but it tilts the bars on the way.
    const unfold = turned && was.spec.component === "bar_chart" ? foldBars(chart.current!, el.current!, was.spec, was.option) : null;
    if (turned && !unfold) fadeLine(el.current!, was.option);
    if (was && was.spec !== spec) chart.current!.dispatchAction({ type: "hideTip" });   // what it names may be gone
    const series = (full.series as object[]).map((s) => ({ ...s, universalTransition: !turned }));
    const easing = turned ? "cubicInOut" : "cubicOut";
    chart.current!.setOption({ ...full, ...touch, series, animation: time > 0 && !unfold && !still(), animationDuration: time, animationDurationUpdate: time, animationEasing: easing, animationEasingUpdate: easing },
      was && frameOf(was.option) === frameOf(full) ? { replaceMerge: ["series"] } : { notMerge: true });
    if (turned || (!was && live)) chart.current!.getZr().flush();   // the old form leaves from the same frame
    unfold?.();
    last.current = { spec, option: { ...full, ...touch }, width };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [width, spec, ...deps]);
  return { el, width };
}
