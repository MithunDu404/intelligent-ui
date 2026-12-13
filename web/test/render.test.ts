import { readFileSync } from "node:fs";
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

test("a widget can't take its frame to another site", () => {
  assert.match(readFileSync(new URL("../index.html", import.meta.url), "utf8"), /frame-src https:\/\/www\.youtube-nocookie\.com;/);
});

test("sandbox srcdoc carries the CSP and the bridge", () => {
  const doc = buildSrcDoc("<div id=x></div>");
  assert.match(doc, /connect-src 'none'/);
  assert.match(doc, /default-src 'none'/);
  assert.match(doc, /script-src 'unsafe-inline';/);   // and no other source
  assert.match(doc, /window\.host = \{ reducedMotion: .* emit/);
});
