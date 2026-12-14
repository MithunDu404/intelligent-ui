import { test } from "node:test";
import assert from "node:assert/strict";
import { prerenderToNodeStream } from "react-dom/static";
import { getReady, Visual } from "../src/registry.tsx";
import { VisualCard } from "../src/VisualCard.tsx";
import { toLineOption } from "../src/components/line-chart-option.ts";

await getReady(["table", "math"]);

async function html(el: React.ReactElement) {
  const { prelude } = await prerenderToNodeStream(el);
  let out = ""; for await (const c of prelude) out += c; return out;
}

test("math specs render with KaTeX", async () => {
  const out = await html(<Visual streaming={false} spec={{ component: "math", latex: "a^2+b^2=c^2" }} />);
  assert.match(out, /class="katex/);
});

test("widgets go to the sandboxed iframe, never into the page", async () => {
  const out = await html(<VisualCard streaming={false} spec={{ component: "widget", title: "W", html: "<script>alert(1)</script>" }} />);
  assert.match(out, /<iframe[^>]*sandbox="allow-scripts"/);
  assert.doesNotMatch(out, /allow-same-origin/);
  assert.doesNotMatch(out, /<script>alert/);              // only inside srcdoc, escaped
  assert.match(await html(<VisualCard streaming spec={{ component: "widget", title: "W" }} />), /aria-busy/);
});

test("line chart series share one x axis and keep gaps as null", () => {
  const opt = toLineOption({ component: "line_chart", title: "S", unit: null, series: [
    { name: "a", points: [{ x: "Jan", y: 1 }, { x: "Feb", y: 2 }] },
    { name: "b", points: [{ x: "Feb", y: 5 }, { x: "Mar", y: 6 }] }] }) as any;
  assert.deepEqual(opt.xAxis.data, ["Jan", "Feb", "Mar"]);
  assert.deepEqual(opt.series[1].data, [null, 5, 6]);
});
