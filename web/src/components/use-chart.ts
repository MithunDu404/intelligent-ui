import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { init, type ECharts, type EChartsCoreOption } from "echarts/core";
import { fadeLine, foldBars } from "./fold.ts";
import { MS, keep, recall, still } from "../motion.ts";
import { useNear, whenNear } from "../near.ts";
import { useTheme, type Theme } from "../theme.ts";
import { usePicking } from "../pick.ts";
import type { Chart } from "../kinds.ts";
import type { Shape } from "./charts/drawing.ts";

interface Hit { seriesName: string; dataIndex: number }
interface Drawn { spec: Chart; option: EChartsCoreOption; width: number; height: number; theme: Theme }

/** The parts of an option that ECharts would keep from an earlier one if the two were merged. */
const frameOf = ({ xAxis, yAxis, legend, radar, visualMap, title, dataZoom }: EChartsCoreOption) =>
  JSON.stringify([xAxis, yAxis, legend, radar, visualMap, title, dataZoom], (key, value: unknown) => (key === "data" || key === "min" || key === "max" ? undefined : value));

/** Charts that can turn into one another have the same family. */
const familyOf = (spec: Chart) => (spec.component === "line_chart" ? "bar_chart" : spec.component);
const formOf = (spec: Chart) => (spec.component === "line_chart" ? spec.look ?? "lines" : spec.component);

/** Its height, as a variable, so that full screen can still make it taller. */
export const tallAs = (px?: number) => (px ? { "--tall": `${px}px` } as CSSProperties : undefined);

/** ECharts listens to the wheel on every chart without saying it won't stop scrolling, so the browser waits for the page before it scrolls
 * over one, and scrolling stutters while an answer is being written. A chart that doesn't zoom with the wheel is made to say so. */
function wheelCantStopScrolling<T>(make: () => T): T {
  const add = EventTarget.prototype.addEventListener;
  EventTarget.prototype.addEventListener = function (this: EventTarget, type: string, listener: EventListenerOrEventListenerObject | null, options?: boolean | AddEventListenerOptions) {
    const wheel = type === "wheel" || type === "mousewheel";
    return add.call(this, type, listener, wheel ? { ...(typeof options === "object" ? options : { capture: !!options }), passive: true } : options);
  };
  try { return make(); } finally { EventTarget.prototype.addEventListener = add; }
}

/** One ECharts instance in a box, redrawn when its option or its width changes. `onPress` gets clicks and taps anywhere on it, in pixels, and `onShape` those on something drawn. */
export function useChart(spec: Chart, option: (width: number, height: number) => EChartsCoreOption, deps: unknown[], onPress?: (chart: ECharts, x: number, y: number, shift: boolean, hit: boolean) => void,
  onShape?: (shape: Shape, shift: boolean, hit: Hit) => void, wheel = false) {
  const el = useRef<HTMLDivElement>(null);
  const chart = useRef<ECharts | null>(null);
  const [width, setWidth] = useState(0);
  const [height, setHeight] = useState(0);
  const press = useRef(onPress);
  press.current = onPress;
  const shape = useRef(onShape);
  shape.current = onShape;
  const { id, live } = usePicking();
  const theme = useTheme();
  const last = useRef<Drawn | null>(null);
  const near = useNear(el, id, !!live);   // one that grows or moves is drawn at once
  const { current: movedHere } = useRef(near);
  useLayoutEffect(() => {
    if (!near) return;
    const box = el.current!;
    const make = () => init(box, undefined, { renderer: "svg" });
    chart.current = wheel ? make() : wheelCantStopScrolling(make);
    chart.current.getZr().on("click", (e) => { if (last.current) press.current?.(chart.current!, e.offsetX, e.offsetY, !!(e.event as unknown as MouseEvent).shiftKey, !!e.target); });
    chart.current.on("click", (e) => shape.current?.((e.data ?? {}) as Shape, !!(e.event?.event as unknown as MouseEvent | undefined)?.shiftKey, { seriesName: e.seriesName ?? "", dataIndex: e.dataIndex }));
    setWidth(box.clientWidth); setHeight(box.clientHeight);
    const ro = new ResizeObserver(() => {
      const now = chart.current;
      if (!now || (now.getWidth() === box.clientWidth && now.getHeight() === box.clientHeight)) return;
      now.resize();
      now.getZr().flush();
      setWidth(box.clientWidth); setHeight(box.clientHeight);
    });
    ro.observe(box);
    return () => { ro.disconnect(); chart.current?.dispose(); if (last.current) keep(`chart-${id}`, last.current); last.current = null; };
  }, [near]);   // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    if (!width) return;
    const draw = () => {
      const full = option(width, height);
      // A tap picks the part and the bar below names its value, so on a touch screen the bubble would only cover things.
      const touch = matchMedia("(pointer: coarse)").matches && { tooltip: { show: false } };
      const kept = last.current || live || !movedHere ? undefined : recall<Drawn>(`chart-${id}`);
      const moved = kept && familyOf(kept.spec) === familyOf(spec) ? kept : undefined;
      if (moved) { chart.current!.setOption({ ...moved.option, animation: false }); chart.current!.getZr().flush(); }
      const was = last.current ?? moved;
      const turned = !!was && formOf(was.spec) !== formOf(spec);
      const time = !was ? (live ? MS.data : 0) : turned ? MS.morph : was.spec !== spec || moved ? MS.data : was.width !== width || was.height !== height ? 0 : MS.quick;
      // ECharts would turn one into the other by itself, but it tilts the bars on the way.
      const unfold = turned && was.spec.component === "bar_chart" && formOf(spec) === "lines" ? foldBars(chart.current!, el.current!, was.spec, was.option) : null;
      if (turned && formOf(was.spec) === "lines") fadeLine(el.current!, was.option);
      if (was && was.spec !== spec) chart.current!.dispatchAction({ type: "hideTip" });   // what it names may be gone
      const series = (full.series as object[]).map((s) => ({ ...s, universalTransition: !turned }));
      const easing = turned ? "cubicInOut" : "cubicOut";
      chart.current!.setOption({ ...full, ...touch, series, animation: time > 0 && !unfold && !still(), animationDuration: time, animationDurationUpdate: time, animationEasing: easing, animationEasingUpdate: easing },
        was && frameOf(was.option) === frameOf(full) ? { replaceMerge: ["series"] } : { notMerge: true });
      if (turned || (!was && live)) chart.current!.getZr().flush();   // the old form leaves from the same frame
      unfold?.();
      last.current = { spec, option: { ...full, ...touch }, width, height, theme };
    };
    if (last.current && last.current.theme !== theme) return whenNear(el.current!, draw);
    draw();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [width, height, spec, theme, ...deps]);
  return { el, width };
}
