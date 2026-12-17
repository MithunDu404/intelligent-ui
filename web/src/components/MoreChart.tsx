import * as echarts from "echarts/core";
import { AriaComponent, TooltipComponent } from "echarts/components";
import { SVGRenderer } from "echarts/renderers";
import { partsOf } from "../edit-spec.ts";
import { CannotDraw, problemOf, type Chart } from "../kinds.ts";
import { usePicking } from "../pick.ts";
import { PickList } from "../PickList.tsx";
import { Sideways } from "../Sideways.tsx";
import { CHART_COLORS, useTheme } from "../theme.ts";
import { themed } from "./chart-theme.ts";
import type { Drawing, Shape } from "./charts/drawing.ts";
import { tallAs, useChart } from "./use-chart.ts";

echarts.use([TooltipComponent, AriaComponent, SVGRenderer]);

/** The view for one kind of chart, from how it is drawn. */
export function chartOf<S extends Chart>(drawing: Drawing<S>) {
  return function MoreChart({ spec, streaming }: { spec: S; streaming: boolean }) {
    const problem = streaming ? null : problemOf(spec);
    if (problem) throw new CannotDraw(problem);
    const theme = useTheme();
    const { picked, marked, scale, toggle, doubtful = [] } = usePicking();
    const parts = partsOf(spec);
    const c = CHART_COLORS[theme];
    /** Set as text, never as HTML: names come from the model. */
    function tip(shape?: Shape): HTMLElement | string {
      const part = parts.find((p) => p.name === shape?.part);
      const [name, ...lines] = shape?.about ?? (part ? [part.name, part.detail ?? ""] : []);
      if (name === undefined) return "";
      const box = document.createElement("div");
      box.append(...[name, ...lines].map((words, i) => Object.assign(document.createElement(i ? "div" : "b"), { textContent: words })));
      return box;
    }
    const { el, width } = useChart(spec, (w, h) => {
      const own = drawing.option(spec, { c, width: w, height: h, scale, parts, done: !streaming, picked, marked, doubtful });
      return {
        color: c.palette, textStyle: themed(c).textStyle, aria: { enabled: true }, ...own,
        tooltip: { trigger: "item", confine: !!drawing.least, ...themed(c).tooltip, formatter: (e: { data?: Shape }) => tip(e.data), ...(own.tooltip as object) },
      };
    }, [theme, streaming, picked, marked, doubtful, scale], (chart, x, y, shift, hit) => {
      const i = hit ? undefined : drawing.near?.(spec, chart, x, y);
      if (i !== undefined && parts[i]) toggle?.(parts[i].name, shift);
    }, (shape, shift) => { if (shape.part !== undefined) toggle?.(shape.part, shift); }, drawing.wheel);
    const chart = <div ref={el} className={toggle ? "chart can-pick" : "chart"} style={{ ...tallAs(width ? drawing.height?.(spec, width) : undefined), minWidth: drawing.least && !problemOf(spec) ? drawing.least(spec) : undefined }} />;
    return <>
      {drawing.least ? <Sideways className="" label={spec.title}>{chart}</Sideways> : chart}
      {!streaming && <PickList parts={parts} label={spec.title} spec={spec} />}
    </>;
  };
}
