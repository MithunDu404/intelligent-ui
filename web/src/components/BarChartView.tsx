import { useEffect, useRef } from "react";
import * as echarts from "echarts/core";
import { BarChart } from "echarts/charts";
import { GridComponent, TooltipComponent, TitleComponent, AriaComponent } from "echarts/components";
import { SVGRenderer } from "echarts/renderers";
import type { BarChart as Spec } from "../visual-spec.gen.ts";
import { toOption } from "./bar-chart-option.ts";

echarts.use([BarChart, GridComponent, TooltipComponent, TitleComponent, AriaComponent, SVGRenderer]);

export default function BarChartView({ spec }: { spec: Spec }) {
  const el = useRef<HTMLDivElement>(null);
  const chart = useRef<echarts.ECharts | null>(null);
  useEffect(() => {
    chart.current = echarts.init(el.current!, undefined, { renderer: "svg" });
    const ro = new ResizeObserver(() => chart.current?.resize());
    ro.observe(el.current!);
    return () => { ro.disconnect(); chart.current?.dispose(); };
  }, []);
  useEffect(() => { chart.current?.setOption(toOption(spec), { notMerge: false }); }, [spec]);
  return <div ref={el} style={{ width: "100%", height: 320 }} />;
}
