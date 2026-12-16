import { test } from "node:test";
import assert from "node:assert/strict";
import { prerenderToNodeStream } from "react-dom/static";
import { getReady, Visual } from "../src/registry.tsx";
import { Skeleton } from "../src/Skeleton.tsx";
import { ThemeContext, CHART_COLORS } from "../src/theme.ts";
import { isSideways, toOption } from "../src/components/bar-chart-option.ts";
import { fitsData, namedAtEnds, toLineOption } from "../src/components/line-chart-option.ts";
import { nextPhase, type VoicePhase, type VoiceSignal } from "../src/voice-state.ts";
import { buildSrcDoc } from "../src/sandbox-doc.ts";

await getReady(["table", "math"]);

async function html(el: React.ReactElement) {
  const { prelude } = await prerenderToNodeStream(el);
  let out = ""; for await (const c of prelude) out += c; return out;
}

test("number and amount columns are right-aligned, text columns are not", async () => {
  const out = await html(<Visual streaming={false} spec={{ component: "table", title: "Plans",
    columns: [{ key: "p", label: "Plan" }, { key: "d", label: "Data" }, { key: "r", label: "Price" }],
    rows: [["Basic", "2 GB/day", "Rs 299"], ["Max", "Unlimited", "Rs 699"]] }} />);
  assert.match(out, /<th scope="col" class="num">(<button[^>]*>)?Price</);
  assert.match(out, /<td class="num barred" style="--share:1;--bar:var\(--ink\)">Rs 699<\/td>/);   // the largest gets the lit bar
  assert.match(out, /<td>Unlimited<\/td>/);                       // mixed column stays left-aligned
});

test("the space held for a visual has its shape and is announced as busy", async () => {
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
  assert.equal(line.xAxis.axisLine.lineStyle.color, CHART_COLORS.light.border);
  assert.ok(!line.series[0].smooth, "no curve the data does not contain");
});

test("a finished bar chart highlights its largest bar, an unfinished one highlights none", () => {
  const spec = { component: "bar_chart" as const, title: "T", unit: null, bars: [{ label: "a", value: 1 }, { label: "b", value: 3 }] };
  const colors = CHART_COLORS.light;
  const done = toOption(spec, colors, { done: true }) as any;
  assert.deepEqual(done.series[0].data.map((d: any) => d.itemStyle.color.colorStops?.[0].color ?? d.itemStyle.color), [colors.soft, colors.palette[0]]);
  assert.deepEqual((toOption(spec, colors) as any).series[0].data, [1, 3]);
  const equal = { ...spec, bars: [{ label: "a", value: 2 }, { label: "b", value: 2 }] };
  assert.deepEqual((toOption(equal, colors, { done: true }) as any).series[0].data, [2, 2]);
});

test("bars run sideways only when their labels would not fit", () => {
  const spec = (labels: string[]) => ({ component: "bar_chart" as const, title: "T", unit: null, bars: labels.map((label) => ({ label, value: 1 })) });
  const long = spec(["Uttar Pradesh", "Maharashtra", "West Bengal", "Madhya Pradesh"]);
  assert.equal(isSideways(long, 860), false);
  assert.equal(isSideways(long, 350), true);
  assert.equal(isSideways(spec(["Jul", "Aug"]), 350), false);
});

test("lines are named at their ends only with room and ends that sit apart", () => {
  const spec = (a: number, b: number) => ({ component: "line_chart" as const, title: "T", unit: null, series: [
    { name: "a", points: [{ x: "1", y: 0 }, { x: "2", y: a }] }, { name: "b", points: [{ x: "1", y: 0 }, { x: "2", y: b }] }] });
  assert.equal(namedAtEnds(spec(10, 4), 860), true);
  assert.equal(namedAtEnds(spec(10, 4), 340), false);
  assert.equal(namedAtEnds(spec(10, 9.9), 860), false);
  assert.equal((toLineOption(spec(10, 9.9), CHART_COLORS.light, { width: 860 }) as any).legend.show, true);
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
  assert.match(buildSrcDoc("<p>hi</p>", "dark"), /<html data-theme="dark">/);
});

test("the model picker puts our picks first, leaves out what can't do the job, and warns", async () => {
  const { RolePicker } = await import("../src/SettingsDialog.tsx");
  const both = ["visuals", "voice"] as import("../src/settings-client.ts").Role[];
  const picks = [
    { id: "anthropic/claude-haiku-5.5", name: "Claude Haiku 5.5", badge: "Best value", roles: [...both, "complex" as const], best_for: both, price_in: 0.1, price_out: 0.5, why: "Best balance.", thinking: "off" as const },
    { id: "openai/gpt-6-luna", name: "GPT-6 Luna", badge: "Fastest for voice", roles: both.slice(1), best_for: [], price_in: 0.1, price_out: 0.5, why: "Quick.", thinking: "off" as const },
    { id: "a/first", name: "First", badge: "Best quality", roles: both.slice(0, 1).concat("complex"), best_for: ["complex" as const], price_in: 2, price_out: 10, why: "Richest.", thinking: "off" as const },
  ];
  const model = (id: string, name: string, structured = true) => ({ id, name, context: 8000, price_in: 1, price_out: 2, tools: true, structured, levels: structured ? ["low" as const, "high" as const] : [], default_level: "high", badge: null });
  const models = { source: "openrouter" as const, models: [model("a/first", "First"), model("openai/gpt-6-luna", "GPT-6 Luna"), model("anthropic/claude-haiku-5.5", "Claude Haiku 5.5"), model("zeta/no-json", "Zeta", false)] };
  const props = { picks, models, disabled: false, onChange: () => {}, onRefresh: () => {} };
  const now = (id: string) => ({ model: id, thinking: "off" as const, source: "settings" as const });
  const visuals = await html(<RolePicker role="visuals" {...props} current={now("anthropic/claude-haiku-5.5")} />);
  const list = visuals.slice(visuals.indexOf("model-list"));
  assert.ok(list.indexOf("Haiku") < list.indexOf("First") && /Recommended/.test(list) && !/Fastest for voice|Zeta/.test(list));
  assert.ok(/aria-pressed="true"/.test(list) && !/warn-text/.test(visuals));
  const levels = [...visuals.matchAll(/<option value="(\w+)"/g)].map((m) => m[1]);
  assert.deepEqual(levels, ["auto", "off", "low", "high"], "only what the model takes, and what is set now");
  const complex = await html(<RolePicker role="complex" {...props} current={{ ...now("openai/gpt-6-luna"), source: "visuals" }} />);
  assert.match(complex, /aria-pressed="true"[^>]*><span class="model-main"><span class="model-name">Same as basic/);
  assert.equal(complex.match(/aria-pressed="true"/g)?.length, 1, "only that it follows, not also the model it follows");
  assert.ok(/Recommended[^R]*Richest/.test(complex) && /Best value/.test(complex) && complex.indexOf("Richest") < complex.indexOf("Best balance"));
  const voice = await html(<RolePicker role="voice" {...props} current={now("some/free-model:free")} />);
  assert.match(voice, /Fastest for voice/);
  assert.match(voice, /doesn&#x27;t list this model/);
  assert.match(await html(<RolePicker role="visuals" {...props} current={now("zeta/no-json")} />), /isn&#x27;t listed with structured outputs/);
});

test("losses get their own colour and their value at the bar's far end", () => {
  const spec = { component: "bar_chart" as const, title: "T", unit: null, bars: [{ label: "a", value: 12 }, { label: "b", value: -8 }] };
  const colors = CHART_COLORS.light;
  const up = (toOption(spec, colors, { done: true }) as any).series[0].data;
  assert.deepEqual(up.map((d: any) => [d.itemStyle.color.colorStops[0].color, d.label.position]), [[colors.palette[0], "top"], [colors.palette[2], "bottom"]]);
  const side = (toOption(spec, colors, { sideways: true }) as any).series[0].data;
  assert.deepEqual(side.map((d: any) => d.label.position), ["right", "left"]);
});

test("sideways bars leave room for the longest value, and many short labels stay upright", () => {
  const spec = (value: number) => ({ component: "bar_chart" as const, title: "T", unit: null, bars: [{ label: "a", value }, { label: "b", value: 1 }] });
  const room = (value: number) => (toOption(spec(value), CHART_COLORS.light, { sideways: true }) as any).grid.right;
  assert.ok(room(987654) > room(9));
  const days = { component: "bar_chart" as const, title: "T", unit: null, bars: Array.from({ length: 30 }, (_, i) => ({ label: `Day ${i + 1}`, value: i })) };
  assert.equal(isSideways(days, 350), false);
});

test("a line's axis fits small changes far from zero, and keeps zero otherwise", () => {
  const spec = (ys: number[]) => ({ component: "line_chart" as const, title: "T", unit: null, series: [{ name: "a", points: ys.map((y, i) => ({ x: String(i), y })) }] });
  assert.deepEqual([[36.6, 38.1], [10, 90], [-5, 5], [4, 4]].map((y) => fitsData(spec(y))), [true, false, false, false]);
});
