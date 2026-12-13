import * as echarts from "echarts/core";
import { AriaComponent, TooltipComponent } from "echarts/components";
import { SVGRenderer } from "echarts/renderers";
import { partsOf } from "../edit-spec.ts";
import type { Chart } from "../kinds.ts";
import { usePicking } from "../pick.ts";
import { PickList } from "../PickList.tsx";
import { CHART_COLORS, useTheme } from "../theme.ts";
import { themed } from "./chart-theme.ts";
import type { Drawing, Shape } from "./charts/drawing.ts";
import { useChart } from "./use-chart.ts";

echarts.use([TooltipComponent, AriaComponent, SVGRenderer]);

/** The view for one kind of chart, from how it is drawn. */
export function chartOf<S extends Chart>(drawing: Drawing<S>) {
  return function MoreChart({ spec, streaming }: { spec: S; streaming: boolean }) {
    const theme = useTheme();
    const { picked, marked, toggle, doubtful = [] } = usePicking();
    const parts = partsOf(spec);
    const c = CHART_COLORS[theme];
    /** Set as text, never as HTML: names come from the model. */
    function tip(shape?: Shape): HTMLElement | string {
      const part = parts.find((p) => p.name === shape?.part);
      if (!part) return "";
      const [box, name, detail] = [document.createElement("div"), document.createElement("b"), document.createElement("div")];
      name.textContent = part.name;
      detail.textContent = part.detail ?? "";
      box.append(name, detail);
      return box;
    }
    const { el, width } = useChart(spec, (w) => ({
      color: c.palette, textStyle: themed(c).textStyle, aria: { enabled: true },
      tooltip: { trigger: "item", ...themed(c).tooltip, formatter: (e: { data?: Shape }) => tip(e.data) },
      ...drawing.option(spec, { c, width: w, parts, done: !streaming, picked, marked, doubtful }),
    }), [theme, streaming, picked, marked, doubtful], (chart, x, y, shift, hit) => {
      const i = hit ? undefined : drawing.near?.(spec, chart, x, y);
      if (i !== undefined && parts[i]) toggle?.(parts[i].name, shift);
    }, (shape, shift) => { if (shape.part !== undefined) toggle?.(shape.part, shift); });
    return <>
      <div ref={el} className={toggle ? "chart can-pick" : "chart"} style={{ height: width ? drawing.height?.(spec, width) : undefined }} />
      {!streaming && <PickList parts={parts} label={spec.title} spec={spec} />}
    </>;
  };
}
