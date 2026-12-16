import { use } from "echarts/core";
import { TreemapChart } from "echarts/charts";
import { CannotDraw } from "../../kinds.ts";
import { shortNumber } from "../../spec-text.ts";
import type { Treemap as Spec } from "../../visual-spec.gen.ts";
import { anyChosen, label, mix, outline, strong, type Drawing } from "./drawing.ts";

use([TreemapChart]);

interface Node { name: string; part: string; value?: number; children?: Node[]; itemStyle: object }

const treemap: Drawing<Spec> = {
  option(spec, look) {
    const { c, parts } = look;
    const chosen = anyChosen(look);
    const biggest = Math.max(1, ...spec.items.map((x) => x.value ?? 0));
    const known = new Set(spec.items.map((x) => x.label));
    const atTop = (item: Spec["items"][number]) => !item.parent || !known.has(item.parent) || item.parent === item.label;
    const owner = spec.items.map((x) => (atTop(x) ? -1 : spec.items.findIndex((p) => p.label === x.parent)));
    const build = (i: number, above: string[], lit: boolean): Node => {
      const item = spec.items[i];
      if (above.includes(item.label)) throw new CannotDraw("the parts go round in a circle");
      const on = lit || strong(look, parts[i].name);
      const inside = spec.items.flatMap((_, j) => (owner[j] === i ? [build(j, [...above, item.label], on)] : []));
      const own = { name: item.label, part: parts[i].name };
      if (inside.length) return { ...own, children: inside, itemStyle: { color: c.page, borderColor: above.length ? mix(c.page, c.soft, 0.3) : c.page, ...outline(look, own.part) } };
      const color = !chosen ? mix(c.page, c.palette[0], 0.1 + 0.22 * Math.max(0, item.value ?? 0) / biggest) : on ? mix(c.page, c.palette[0], 0.42) : mix(c.page, c.soft, 0.3);
      return { ...own, value: Math.max(0, item.value ?? 0), itemStyle: { color, borderRadius: 6, ...outline(look, own.part) } };
    };
    const name = { ...label(c), fontWeight: 600 };
    return {
      series: [{
        type: "treemap", id: "one", left: 0, right: 0, top: 0, bottom: 0, roam: false, nodeClick: false, breadcrumb: { show: false }, squareRatio: 1, emphasis: { disabled: true },
        label: {
          ...label(c), position: "insideTopLeft", padding: 4, lineHeight: 18, overflow: "truncate", ellipsis: "…", rich: { n: name, v: { ...label(c), fontSize: 13 } },
          formatter: (p: { name: string; value: number }) => `{n|${p.name}}\n{v|${shortNumber(p.value)}}`,
        },
        upperLabel: { show: true, height: 26, ...name, formatter: (p: { name: string; value: number }) => `${p.name}  ${shortNumber(p.value)}` },
        itemStyle: { borderColor: c.page, gapWidth: 3, borderWidth: 0 },
        levels: [{ itemStyle: { gapWidth: 12, borderWidth: 0 }, upperLabel: { show: false } }],
        data: spec.items.flatMap((x, i) => (atTop(x) ? [build(i, [], false)] : [])),
      }],
    };
  },
  height: (_spec, width) => (width < 520 ? 420 : 400),
};
export default treemap;
