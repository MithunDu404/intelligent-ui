import { use } from "echarts/core";
import { FunnelChart } from "echarts/charts";
import { formatNumber, withUnit } from "../../spec-text.ts";
import type { Funnel as Spec } from "../../visual-spec.gen.ts";
import { folded, label, outline, quiet, strong, type Drawing } from "./drawing.ts";

use([FunnelChart]);

const funnel: Drawing<Spec> = {
  option(spec, look) {
    const { c, parts, width } = look;
    const most = Math.max(...spec.stages.map((s) => s.value), 0);
    const last = spec.stages.length - 1;
    const share = width < 520 ? 0.42 : 0.56;
    /** Far enough out that a name is clear of the widest part of its own step. */
    const clear = (i: number) => 14 + (most ? ((spec.stages[i].value - (spec.stages[i + 1]?.value ?? 0)) / most) * width * share : 0) / 4;
    return {
      series: [{
        type: "funnel", id: "one", sort: "none", left: 0, top: 8, bottom: 8, width: `${share * 100}%`, min: 0, max: most || 1, minSize: "2%", gap: 3, emphasis: { disabled: true },
        labelLine: { lineStyle: { color: c.border } },
        label: {
          ...label(c), position: "right", lineHeight: 19, formatter: (p: { data: { name: string; told: string } }) => [...p.data.name.split("\n").map((l) => `{n|${l}}`), ...p.data.told.split("\n").map((l) => `{v|${l}}`)].join("\n"),
          rich: { n: { ...label(c), fontWeight: 600 }, v: quiet(c) },
        },
        data: spec.stages.map((s, i) => {
          const before = spec.stages[i - 1]?.value;
          const left = before ? `${width < 520 ? "\n" : ", "}${formatNumber(Math.round((s.value / before) * 100))}% of the step before` : "";
          return {
            name: width < 520 ? folded(s.label, 18) : s.label, value: s.value, part: parts[i].name, told: `${withUnit(s.value, spec.unit)}${left}`, labelLine: { length: Math.max(14, clear(i)) },
            itemStyle: { color: strong(look, parts[i].name, i === last) ? c.palette[0] : c.soft, borderWidth: 0, ...outline(look, parts[i].name) },
          };
        }),
      }],
    };
  },
  height: (spec, width) => Math.max(220, spec.stages.length * (width < 520 ? 84 : 68)),
};
export default funnel;
