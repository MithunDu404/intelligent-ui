import { test } from "node:test";
import assert from "node:assert/strict";
import { buildSrcDoc } from "../src/sandbox-doc.ts";

const spec = { component: "bar_chart" as const, title: "Sales", unit: "INR",
  bars: [{ label: "Q1", value: 3 }, { label: "Q2", value: 5 }] };

test("ECharts renders a spec to SVG on the server (for previews, email, PDF)", async () => {
  const { barChartSVG } = await import("../src/ssr-chart.ts");
  const svg = barChartSVG(spec);
  assert.match(svg, /^<svg role="img" aria-label="Sales: Q1 3 INR, Q2 5 INR"/);
  assert.match(svg, />Q1</);
  console.log("svg bytes:", svg.length);
});

test("sandbox srcdoc carries the CSP and the bridge", () => {
  const doc = buildSrcDoc("<div id=x></div>");
  assert.match(doc, /connect-src 'none'/);
  assert.match(doc, /default-src 'none'/);
  assert.match(doc, /window\.host = \{ emit/);
});
