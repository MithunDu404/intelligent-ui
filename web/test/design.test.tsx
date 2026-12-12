import { test } from "node:test";
import assert from "node:assert/strict";
import { prerenderToNodeStream } from "react-dom/static";
import { Visual } from "../src/registry.tsx";
import { Skeleton } from "../src/Skeleton.tsx";
import { ThemeContext, CHART_COLORS } from "../src/theme.ts";
import { toOption } from "../src/components/bar-chart-option.ts";
import { toLineOption } from "../src/components/line-chart-option.ts";
import { nextPhase, type VoicePhase, type VoiceSignal } from "../src/voice-state.ts";
import { buildSrcDoc } from "../src/sandbox-doc.ts";

async function html(el: React.ReactElement) {
  const { prelude } = await prerenderToNodeStream(el);
  let out = ""; for await (const c of prelude) out += c; return out;
}

test("number and amount columns are right-aligned, text columns are not", async () => {
  const out = await html(<Visual streaming={false} spec={{ component: "table", title: "Plans",
    columns: [{ key: "p", label: "Plan" }, { key: "d", label: "Data" }, { key: "r", label: "Price" }],
    rows: [["Basic", "2 GB/day", "Rs 299"], ["Max", "Unlimited", "Rs 699"]] }} />);
  assert.match(out, /<th scope="col" class="num">Price<\/th>/);
  assert.match(out, /<td class="num">Rs 699<\/td>/);
  assert.match(out, /<td>Unlimited<\/td>/);                       // mixed column stays left-aligned
});

test("skeletons take the shape of the visual on its way and are announced as busy", async () => {
  const bars = await html(<Skeleton component="bar_chart" />);
  assert.match(bars, /skeleton-bars/);
  assert.match(bars, /aria-busy="true"/);
  assert.match(await html(<Skeleton component="table" />), /skeleton-rows/);
  assert.match(await html(<Skeleton />), /skeleton-block/);
});

test("charts take the theme's colours and still work without them", () => {
  const spec = { component: "bar_chart" as const, title: "T", unit: null, bars: [{ label: "a", value: 1 }] };
  const dark = toOption(spec, CHART_COLORS.dark) as any;
  assert.deepEqual(dark.color, CHART_COLORS.dark.palette);
  assert.equal(dark.yAxis.axisLabel.color, CHART_COLORS.dark.muted);
  const plain = toOption(spec) as any;
  assert.equal(plain.color, undefined);
  assert.deepEqual(plain.series[0].data, [1]);
  const line = toLineOption({ component: "line_chart", title: "S", unit: null,
    series: [{ name: "a", points: [{ x: "Jan", y: 1 }] }] }, CHART_COLORS.light) as any;
  assert.equal(line.title.textStyle.color, CHART_COLORS.light.text);
  assert.ok(line.series[0].areaStyle, "a single series gets a soft area fill");
});

test("views render inside either theme", async () => {
  for (const theme of ["light", "dark"] as const) {
    const out = await html(<ThemeContext.Provider value={theme}>
      <Visual streaming={false} spec={{ component: "math", latex: "e^{i\\pi}+1=0" }} />
    </ThemeContext.Provider>);
    assert.match(out, /class="katex/);
  }
});

test("voice phases follow the conversation", () => {
  const run = (signals: VoiceSignal[], from: VoicePhase = "off") => signals.reduce(nextPhase, from);
  assert.equal(run(["connect"]), "connecting");
  assert.equal(run(["connect", "ready"]), "listening");
  assert.equal(run(["connect", "ready", "userStarted"]), "hearing");
  assert.equal(run(["connect", "ready", "userStarted", "userStopped"]), "thinking");
  assert.equal(run(["connect", "ready", "userStarted", "userStopped", "botStarted"]), "speaking");
  assert.equal(run(["connect", "ready", "botStarted", "botStopped"]), "listening");
  assert.equal(run(["connect", "ready", "botStarted", "userStarted"]), "hearing", "talking over the bot interrupts it");
  assert.equal(run(["connect", "ready", "botStarted", "disconnected"]), "off");
  assert.equal(run(["userStarted", "botStarted"]), "off", "events before connecting are ignored");
});

test("widgets report their height so the frame can fit them", () => {
  const doc = buildSrcDoc("<p>hi</p>");
  assert.match(doc, /__widget_height/);
  assert.match(doc, /connect-src 'none'/);                         // the sandbox policy is unchanged
});
