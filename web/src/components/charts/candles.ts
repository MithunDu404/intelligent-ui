import { use } from "echarts/core";
import { CandlestickChart } from "echarts/charts";
import { DataZoomInsideComponent, DataZoomSliderComponent, GridComponent } from "echarts/components";
import { readableLabels } from "../../spec-text.ts";
import type { Candlestick as Spec } from "../../visual-spec.gen.ts";
import { themed } from "../chart-theme.ts";
import { anyChosen, outline, strong, type Drawing } from "./drawing.ts";

use([CandlestickChart, GridComponent, DataZoomInsideComponent, DataZoomSliderComponent]);

const THIN = 9;   // px a day needs; with less, part of them can be looked at closely

const candles: Drawing<Spec> = {
  option(spec, look) {
    const { c, parts, width } = look;
    const many = look.done && spec.candles.length * THIN > width;
    const t = themed(c, spec.unit);
    const chosen = anyChosen(look);
    const [up, , down] = c.palette;
    return {
      grid: { left: 0, right: 0, top: 12, bottom: many ? 52 : 0, outerBoundsMode: "same", outerBoundsContain: "axisLabel" },
      xAxis: { type: "category", data: readableLabels(spec.candles.map((x) => x.date)), ...t.category },
      yAxis: { type: "value", ...t.value, scale: true, min: look.scale?.[0] ?? null, max: look.scale?.[1] ?? null },
      dataZoom: many ? [
        { type: "inside", zoomOnMouseWheel: "ctrl", moveOnMouseMove: false, moveOnMouseWheel: false },
        { type: "slider", bottom: 4, height: 28, left: 8, right: 8, brushSelect: false, showDetail: false, borderColor: c.grid, fillerColor: `${c.palette[0]}22`, dataBackground: { lineStyle: { color: c.border }, areaStyle: { color: c.grid } }, selectedDataBackground: { lineStyle: { color: up }, areaStyle: { color: c.soft } },
          handleStyle: { color: c.surface, borderColor: c.border }, moveHandleSize: 0 },
      ] : [],
      series: [{
        type: "candlestick", id: "one", barMaxWidth: 22, emphasis: { disabled: true }, itemStyle: { color: up, borderColor: up, color0: down, borderColor0: down, borderWidth: 1.5 },
        data: spec.candles.map((x, i) => {
          const line = outline(look, parts[i].name);
          return {
            value: [x.open, x.close, x.low, x.high],   // the order ECharts wants
            part: parts[i].name, itemStyle: { opacity: !chosen || strong(look, parts[i].name) ? 1 : 0.3, ...line, ...(line.borderColor && { borderColor0: line.borderColor }) },
          };
        }),
      }],
    };
  },
  wheel: true,
  near: (_spec, chart, x, y) => (chart.containPixel({ gridIndex: 0 }, [x, y]) ? chart.convertFromPixel({ gridIndex: 0 }, [x, y])[0] : undefined),
};
export default candles;
