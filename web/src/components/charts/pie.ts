import { use } from "echarts/core";
import { PieChart } from "echarts/charts";
import { TitleComponent } from "echarts/components";
import { formatNumber, shortNumber, withUnit } from "../../spec-text.ts";
import type { PieChart as Spec } from "../../visual-spec.gen.ts";
import { folded, label, outline, quiet, strong, type Drawing } from "./drawing.ts";

use([PieChart, TitleComponent]);

const NARROW = 520;     // px
const MOST = [8, 6];    // slices, and on a phone; after that the small ones go together

const pie: Drawing<Spec> = {
  option(spec, look) {
    const { c, parts, width, done } = look;
    const all = spec.slices.reduce((n, s) => n + s.value, 0);
    const sorted = spec.slices.map((s, i) => ({ label: s.label, value: s.value, part: parts[i].name as string | undefined })).sort((a, b) => b.value - a.value);
    const narrow = width < NARROW;
    const most = MOST[narrow ? 1 : 0];
    const rest = sorted.length > most ? sorted.slice(most - 1) : [];
    const shown = rest.length ? [...sorted.slice(0, most - 1), { label: `${rest.length} others`, value: rest.reduce((n, s) => n + s.value, 0), part: undefined }] : sorted;
    const share = (v: number) => (all ? `${formatNumber(Math.round((v / all) * 1000) / 10)}%` : "");
    const top = done && sorted.length > 1 && sorted[0].value > sorted[1].value ? sorted[0].part : undefined;
    return {
      // The bubble keeps to the side the pointer is on, so the total in the middle stays in view.
      tooltip: { position: (at: number[], _: unknown, __: unknown, ___: unknown, size: { contentSize: number[]; viewSize: number[] }) =>
        [at[0] < size.viewSize[0] / 2 ? at[0] - size.contentSize[0] - 16 : at[0] + 16, at[1] - size.contentSize[1] / 2] },
      title: spec.unit === "%" ? { show: false } : {
        left: "center", top: "center", text: withUnit(all, spec.unit).length < 10 ? withUnit(all, spec.unit) : shortNumber(all), subtext: "in all", itemGap: 0,
        textStyle: { ...label(c), fontSize: narrow ? 18 : 24, fontWeight: 600 }, subtextStyle: quiet(c),
      },
      series: [{
        type: "pie", id: "one", radius: narrow ? ["40%", "54%"] : ["62%", "78%"], center: ["50%", "50%"], startAngle: 90, padAngle: shown.length > 1 ? 2 : 0, minAngle: 2,
        animationType: "expansion", emphasis: { scale: true, scaleSize: 4 }, labelLine: { length: narrow ? 18 : 22, length2: narrow ? 4 : 10,   // clear of the ring, even below it
          lineStyle: { color: c.border } },
        label: {
          ...label(c), lineHeight: 19, formatter: (p: { data: { name: string; told: string } }) => `${p.data.name.split("\n").map((l) => `{n|${l}}`).join("\n")}\n{v|${p.data.told}}`,
          rich: { n: { ...label(c), fontWeight: 600 }, v: quiet(c) },
        },
        data: shown.map((s) => ({ s, names: s.part === undefined ? rest.map((r) => r.part!) : [s.part] })).map(({ s, names }) => ({
          name: narrow ? folded(s.label) : s.label, value: s.value, part: s.part, ...(s.part === undefined && { about: [s.label, ...rest.map((r) => `${r.part}: ${withUnit(r.value, spec.unit)}`)] }),
          told: spec.unit === "%" ? withUnit(s.value, "%") : narrow ? share(s.value) : `${withUnit(s.value, spec.unit)}, ${share(s.value)}`,
          itemStyle: { color: names.some((n) => strong(look, n, n === top)) ? c.palette[0] : c.soft, borderRadius: 0, ...names.map((n) => outline(look, n)).find((o) => o.borderColor) },
        })),
      }],
    };
  },
};
export default pie;
