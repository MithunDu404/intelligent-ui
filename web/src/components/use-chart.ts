import { useEffect, useRef, useState } from "react";
import { init, type ECharts, type EChartsCoreOption } from "echarts/core";

/** One ECharts instance in a box, redrawn when its option or its width changes. `onPress` gets clicks and taps anywhere on it, in pixels. */
export function useChart(option: (width: number) => EChartsCoreOption, deps: unknown[], onPress?: (chart: ECharts, x: number, y: number, shift: boolean) => void) {
  const el = useRef<HTMLDivElement>(null);
  const chart = useRef<ECharts | null>(null);
  const [width, setWidth] = useState(0);
  const press = useRef(onPress);
  press.current = onPress;
  const drawn = useRef(false);
  useEffect(() => {
    const box = el.current!;
    chart.current = init(box, undefined, { renderer: "svg" });
    chart.current.getZr().on("click", (e) => { if (drawn.current) press.current?.(chart.current!, e.offsetX, e.offsetY, !!(e.event as unknown as MouseEvent).shiftKey); });
    const ro = new ResizeObserver(() => { chart.current?.resize(); setWidth(box.clientWidth); });
    ro.observe(box);
    return () => { ro.disconnect(); chart.current?.dispose(); drawn.current = false; };
  }, []);
  useEffect(() => {
    if (!width) return;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const full = option(width);
    // A tap picks the part and the bar below names its value, so on a touch screen the bubble would only cover things.
    const touch = matchMedia("(pointer: coarse)").matches && { tooltip: { show: false } };
    chart.current?.setOption({ ...full, ...touch, ...(still && { animation: false }) }, { replaceMerge: ["series"] });
    drawn.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [width, ...deps]);
  return { el, width };
}
