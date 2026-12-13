import { use } from "echarts/core";
import { CandlestickChart } from "echarts/charts";
import { GridComponent } from "echarts/components";
import { readableLabels } from "../../spec-text.ts";
import type { Candlestick as Spec } from "../../visual-spec.gen.ts";
import { themed } from "../chart-theme.ts";
import { anyChosen, outline, strong, type Drawing } from "./drawing.ts";

use([CandlestickChart, GridComponent]);

const candles: Drawing<Spec> = {
  option(spec, look) {
    const { c, parts } = look;
    const t = themed(c, spec.unit);
    const chosen = anyChosen(look);
    const [up, down] = c.palette;
    return {
      grid: { left: 0, right: 0, top: 12, bottom: 0, outerBoundsMode: "same", outerBoundsContain: "axisLabel" },
      xAxis: { type: "category", data: readableLabels(spec.candles.map((x) => x.date)), ...t.category },
      yAxis: { type: "value", ...t.value, scale: true },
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
  near: (_spec, chart, x, y) => (chart.containPixel({ gridIndex: 0 }, [x, y]) ? chart.convertFromPixel({ gridIndex: 0 }, [x, y])[0] : undefined),
};
export default candles;
