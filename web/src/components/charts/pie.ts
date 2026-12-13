import { use } from "echarts/core";
import { PieChart } from "echarts/charts";
import { TitleComponent } from "echarts/components";
import { CannotDraw } from "../../kinds.ts";
import { formatNumber, shortNumber, withUnit } from "../../spec-text.ts";
import type { PieChart as Spec } from "../../visual-spec.gen.ts";
import { label, outline, quiet, strong, type Drawing } from "./drawing.ts";

use([PieChart, TitleComponent]);

const NARROW = 520;     // px
const MOST = [8, 6];    // slices, and on a phone; after that the small ones go together

const LINE = 11;        // letters in a line on a phone
/** A long name on two lines at most, so it stays beside its slice. */
function folded(name: string): string {
  if (name.length <= LINE) return name;
  const cut = name.lastIndexOf(" ", LINE);
  const [first, rest] = cut > 0 ? [name.slice(0, cut), name.slice(cut + 1)] : [name.slice(0, LINE), name.slice(LINE)];
  return `${first}\n${rest.length > LINE ? `${rest.slice(0, LINE - 1)}…` : rest}`;
}

const pie: Drawing<Spec> = {
  option(spec, look) {
    const { c, parts, width, done } = look;
    if (spec.slices.some((s) => s.value < 0)) throw new CannotDraw("a pie can't show values below zero");
    const all = spec.slices.reduce((n, s) => n + s.value, 0);
    const sorted = spec.slices.map((s, i) => ({ label: s.label, value: s.value, part: parts[i].name as string | undefined })).sort((a, b) => b.value - a.value);
    const narrow = width < NARROW;
    const most = MOST[narrow ? 1 : 0];
    const rest = sorted.length > most ? sorted.slice(most - 1) : [];
    const shown = rest.length ? [...sorted.slice(0, most - 1), { label: `${rest.length} others`, value: rest.reduce((n, s) => n + s.value, 0), part: undefined }] : sorted;
    const share = (v: number) => (all ? `${formatNumber(Math.round((v / all) * 1000) / 10)}%` : "");
    const top = done && sorted.length > 1 && sorted[0].value > sorted[1].value ? sorted[0].part : undefined;
    return {
      title: spec.unit === "%" ? { show: false } : {
        left: "center", top: "center", text: withUnit(all, spec.unit).length < 10 ? withUnit(all, spec.unit) : shortNumber(all), subtext: "in all", itemGap: 0,
        textStyle: { ...label(c), fontSize: narrow ? 18 : 24, fontWeight: 600 }, subtextStyle: quiet(c),
      },
      series: [{
        type: "pie", id: "one", radius: narrow ? ["32%", "54%"] : ["48%", "78%"], center: ["50%", "50%"], startAngle: 90, padAngle: shown.length > 1 ? 1.5 : 0, minAngle: 2,
        emphasis: { scale: false }, labelLine: { length: narrow ? 18 : 22, length2: narrow ? 4 : 10,   // clear of the ring, even below it
          lineStyle: { color: c.border } },
        label: {
          ...label(c), lineHeight: 19, formatter: (p: { data: { name: string; told: string } }) => `${p.data.name.split("\n").map((l) => `{n|${l}}`).join("\n")}\n{v|${p.data.told}}`,
          rich: { n: { ...label(c), fontWeight: 600 }, v: quiet(c) },
        },
        data: shown.map((s) => ({
          name: narrow ? folded(s.label) : s.label, value: s.value, part: s.part,
          told: spec.unit === "%" ? withUnit(s.value, "%") : narrow ? share(s.value) : `${withUnit(s.value, spec.unit)}, ${share(s.value)}`,
          itemStyle: { color: strong(look, s.part ?? "", s.part !== undefined && s.part === top) ? c.palette[0] : c.soft, borderRadius: 3, ...outline(look, s.part ?? "") },
        })),
      }],
    };
  },
};
export default pie;
