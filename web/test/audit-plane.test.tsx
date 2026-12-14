import { test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { Component, act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { readFormula } from "../src/formula.ts";
import { CannotDraw } from "../src/kinds.ts";
import { recall } from "../src/motion.ts";
import { PickContext } from "../src/pick.ts";
import { SandboxFrame } from "../src/SandboxFrame.tsx";
import { CHART_COLORS } from "../src/theme.ts";
import { Numbers, placeIn } from "../src/components/Plane.tsx";
import { solve } from "../src/components/geometry.ts";
import { firstFrame } from "../src/components/plot-read.ts";
import { BAR, LINE, layOut } from "../src/components/timeline-layout.ts";
import DiagramView, { look } from "../src/components/DiagramView.tsx";
import GeometryView from "../src/components/GeometryView.tsx";
import PlotView from "../src/components/PlotView.tsx";
import TimelineView from "../src/components/TimelineView.tsx";
import type { Geometry, Plot, Timeline } from "../src/visual-spec.gen.ts";

const curve = (formula: string, more = {}) => ({ label: null, kind: "y" as const, formula, formula_y: null, start: null, end: null, dashed: false, ...more });
const plot = (curves: Plot["curves"], more: Partial<Plot> = {}): Plot => ({ component: "plot", title: "P", x_label: null, y_label: null, x_min: -5, x_max: 5, y_min: null, y_max: null, curves, marks: null, sliders: null, ...more });
const pt = (name: string, x: number, y: number, rule: Geometry["points"][number]["rule"] = "free", of: string[] = []) => ({ name, x, y, rule, of });
const approx = (a: number, b: number, eps = 1e-6) => assert.ok(Math.abs(a - b) <= eps, `expected ${a} ≈ ${b}`);

async function mount(el: React.ReactElement, width = 600) {
  const dom = new JSDOM("<!doctype html><html><body><div id='root'></div></body></html>", { url: "http://localhost/" });
  const prev = {
    window: globalThis.window, document: globalThis.document, Element: globalThis.Element, HTMLElement: globalThis.HTMLElement,
    SVGElement: globalThis.SVGElement, ResizeObserver: globalThis.ResizeObserver, DOMParser: globalThis.DOMParser,
    CSSStyleSheet: globalThis.CSSStyleSheet,
    PointerEvent: (globalThis as Record<string, unknown>).PointerEvent,
    requestAnimationFrame: globalThis.requestAnimationFrame, cancelAnimationFrame: globalThis.cancelAnimationFrame,
    matchMedia: globalThis.matchMedia,
  };
  Object.assign(globalThis, {
    window: dom.window, document: dom.window.document, Element: dom.window.Element,
    HTMLElement: dom.window.HTMLElement, SVGElement: dom.window.SVGElement, DOMParser: dom.window.DOMParser,
    CSSStyleSheet: dom.window.CSSStyleSheet,
    PointerEvent: dom.window.MouseEvent,
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
    requestAnimationFrame: (cb: FrameRequestCallback) => setTimeout(() => cb(performance.now()), 16) as unknown as number,
    cancelAnimationFrame: (id: number) => clearTimeout(id),
    ResizeObserver: class {
      cb: ResizeObserverCallback;
      constructor(cb: ResizeObserverCallback) { this.cb = cb; }
      observe(target: Element) {
        Object.defineProperty(target, "clientWidth", { configurable: true, value: width });
        this.cb([{ target } as ResizeObserverEntry], this);
      }
      unobserve() {}
      disconnect() {}
    },
  });
  Object.defineProperty(dom.window.Element.prototype, "getBoundingClientRect", {
    configurable: true,
    value() { return { left: 0, top: 0, right: width, bottom: 400, width, height: 400, x: 0, y: 0, toJSON() {} }; },
  });
  (dom.window.Element.prototype as unknown as { setPointerCapture: () => void }).setPointerCapture = () => {};
  (dom.window.Element.prototype as unknown as { getAnimations: () => unknown[] }).getAnimations = () => [];
  (dom.window.Element.prototype as unknown as { animate: () => { onfinish: null; oncancel: null } }).animate = () => ({ onfinish: null, oncancel: null });
  (dom.window.SVGElement.prototype as unknown as { getBBox: () => { x: number; y: number; width: number; height: number } }).getBBox = () => ({ x: 0, y: 0, width: 40, height: 20 });
  (dom.window.SVGElement.prototype as unknown as { getComputedTextLength: () => number }).getComputedTextLength = () => 20;
  (dom.window.SVGElement.prototype as unknown as { getTotalLength: () => number }).getTotalLength = () => 0;
  (dom.window.HTMLCanvasElement.prototype as unknown as { getContext: () => unknown }).getContext = () => ({ font: "", measureText: (t: string) => ({ width: t.length * 8 }) });
  Object.defineProperty(dom.window.document, "fonts", { configurable: true, value: { load: async () => [] } });
  const container = dom.window.document.getElementById("root")!;
  const root = createRoot(container);
  await act(async () => { root.render(el); });
  return {
    dom, container,
    rerender: async (next: React.ReactElement) => { await act(async () => { root.render(next); }); },
    cleanup: async () => {
      await act(async () => { root.unmount(); });
      Object.assign(globalThis, prev);
      dom.window.close();
    },
  };
}

test("1. formula.ts closesBar handles nested bars inside parens and functions", () => {
  approx(readFormula("|sin(|x|)|", ["x"]).at({ x: -1 }), Math.sin(1));
  assert.equal(readFormula("|(|x|)|", ["x"]).at({ x: -4 }), 4);
  assert.equal(readFormula("|max(|x|,1)|", ["x"]).at({ x: -3 }), 3);
  assert.equal(readFormula("|max(|x|,1)|", ["x"]).at({ x: -0.5 }), 1);
  assert.equal(readFormula("|sin(|x| + |y|)|", ["x", "y"]).at({ x: 0, y: 0 }), 0);
});

test("2. plot-read.ts firstFrame swaps reversed y_min and y_max", () => {
  const spec = plot([curve("x")], { x_min: -4, x_max: 4, y_min: 10, y_max: -2 });
  const f = firstFrame(spec, { lines: [], marks: [], names: [], sliders: [], start: {}, round: false, bad: [] }, 600, 400);
  assert.deepEqual([f.y0, f.y1], [-2, 10]);
});

test("3. SandboxFrame settles after a burst, blocks growth loops, and resets on code change", async () => {
  const m = await mount(<SandboxFrame code="<p>a</p>" title="W" onEvent={() => {}} />);
  const iframe = m.container.querySelector("iframe")!;
  const sendH = (h: number) => m.dom.window.dispatchEvent(new m.dom.window.MessageEvent("message", { source: iframe.contentWindow, data: { __widget_height: h } }));

  await act(async () => { for (let i = 0; i < 16; i++) sendH(200 + i * 20); });
  assert.equal(iframe.style.height, "420px");

  await act(async () => { await new Promise((r) => setTimeout(r, 200)); });
  assert.equal(iframe.style.height, "500px");

  await act(async () => { sendH(520); sendH(540); });
  await act(async () => { await new Promise((r) => setTimeout(r, 200)); });
  assert.equal(iframe.style.height, "500px");

  await m.rerender(<SandboxFrame code="<p>b</p>" title="W" onEvent={() => {}} />);
  const iframe2 = m.container.querySelector("iframe")!;
  await act(async () => { sendH(610); });
  assert.equal(iframe2.style.height, "610px");
  await m.cleanup();
});

test("4. GeometryView lets drag on non-draggable point pan, keeps click-to-pick, and free hit r=22", async () => {
  const spec: Geometry = {
    component: "geometry", title: "G", axes: false, note: null, shapes: [],
    points: [pt("O", 0, 0, "fixed"), pt("F", 2, 2, "free")],
  };
  let picked = "";
  const m = await mount(
    <PickContext.Provider value={{ id: "g-pan", picked: [], marked: [], toggle: (n) => { picked = n; } }}>
      <GeometryView spec={spec} streaming={false} />
    </PickContext.Provider>,
  );
  const oEl = [...m.container.querySelectorAll("g.geo-point")].find((g) => g.textContent === "O")!;
  const fHit = [...m.container.querySelectorAll("g.geo-point")].find((g) => g.textContent === "F")!.querySelector(".geo-hit-dot")!;
  assert.equal(fHit.getAttribute("r"), "22");

  await act(async () => {
    oEl.dispatchEvent(new m.dom.window.MouseEvent("pointerdown", { clientX: 50, clientY: 50, bubbles: true }));
    oEl.dispatchEvent(new m.dom.window.MouseEvent("pointermove", { clientX: 90, clientY: 50, bubbles: true }));
    oEl.dispatchEvent(new m.dom.window.MouseEvent("pointerup", { clientX: 90, clientY: 50, bubbles: true }));
  });
  assert.equal(picked, "");
  assert.match(m.container.querySelector(".plane-zoom")!.textContent ?? "", /Reset/);

  await act(async () => {
    oEl.dispatchEvent(new m.dom.window.MouseEvent("pointerdown", { clientX: 50, clientY: 50, bubbles: true }));
    oEl.dispatchEvent(new m.dom.window.MouseEvent("pointerup", { clientX: 50, clientY: 50, bubbles: true }));
  });
  assert.equal(picked, "O");
  await m.cleanup();
});

test("5. TimelineView/timeline-layout wraps long lanes and sizes tall hit area from real rows", async () => {
  const spec: Timeline = {
    component: "timeline", title: "T",
    events: [{ label: "Launch", start: "2020-01-01", end: "2021-06-15", lane: "Platform Engineering Infrastructure Group", note: null }],
  };
  const laid = layOut(spec, 320, (t) => t.length * 8);
  assert.ok(laid.events[0].lane!.includes("\n"));

  const m = await mount(<TimelineView spec={spec} streaming={false} />, 320);
  const hit = m.container.querySelector("rect.timeline-hit")!;
  const laneLines = laid.events[0].lane!.split("\n").length;
  const rows = Math.max(laid.events[0].label.length + laneLines, laid.events[0].date.split("\n").length);
  assert.equal(Number(hit.getAttribute("height")), Math.max(BAR, rows * LINE + 4));
  await m.cleanup();
});

test("6. timeline-layout non-deep mode avoids overlapping ticks at clamped edges", () => {
  const spec: Timeline = {
    component: "timeline", title: "T",
    events: [{ label: "A", start: "1999-12-20", end: null, lane: null, note: null }, { label: "B", start: "2001-02-10", end: null, lane: null, note: null }],
  };
  const wide = (t: string) => t.length * 10;
  const laid = layOut(spec, 560, wide);
  for (let i = 1; i < laid.ticks.length; i++) {
    const prev = laid.ticks[i - 1];
    const cur = laid.ticks[i];
    assert.ok(cur.textX - wide(cur.text) / 2 >= prev.textX + wide(prev.text) / 2 + 10);
  }
});

test("7. PlotView uses yStep for y readout so small y values do not round to 0", async () => {
  const spec = plot([curve("1e-8")], { x_min: 0, x_max: 1000, y_min: 0, y_max: 2e-8 });
  const m = await mount(<PlotView spec={spec} streaming={false} />);
  const svg = m.container.querySelector("svg.plane")!;
  await act(async () => {
    svg.dispatchEvent(new m.dom.window.KeyboardEvent("keydown", { key: ".", bubbles: true }));
  });
  const txt = m.container.querySelector(".plot-readout span")!.textContent ?? "";
  assert.notEqual(txt, "0");
  assert.match(txt, /1e−8/);
  await m.cleanup();
});

test("8. PlotView placedMarks skips area marks with NaN label position without polluting tagPlacer", async () => {
  const spec = plot([curve("cos(t)", { kind: "parametric", formula_y: "sin(t)", start: 0, end: 2 })], {
    marks: [
      { kind: "area", curve: 1, x: "NaN", to: "1", y: null, label: "BadArea" },
      { kind: "point", curve: 1, x: "0", to: null, y: null, label: "P" },
    ],
  });
  const badSpec = plot([curve("1/(t-0.5)", { kind: "parametric", formula_y: "t", start: 0, end: 1 })], {
    marks: [
      { kind: "area", curve: 1, x: "0", to: "1", y: null, label: "NaNArea" },
      { kind: "point", curve: 1, x: "0", to: null, y: null, label: "Origin" },
    ],
  });
  void spec;
  const m = await mount(<PlotView spec={badSpec} streaming={false} />);
  const tags = [...m.container.querySelectorAll("text.plane-tag")];
  assert.ok(tags.every((t) => !Number.isNaN(Number(t.getAttribute("x"))) && !Number.isNaN(Number(t.getAttribute("y")))));
  assert.equal(tags.some((t) => t.textContent === "NaNArea"), false);
  assert.equal(tags.some((t) => t.textContent?.startsWith("Origin")), true);
  await m.cleanup();
});

test("9. PlotView comma and period keys walk along parametric and polar curves", async () => {
  const spec = plot([curve("2", { kind: "polar" })], { x_min: -3, x_max: 3, y_min: -3, y_max: 3 });
  const m = await mount(<PlotView spec={spec} streaming={false} />);
  const svg = m.container.querySelector("svg.plane")!;
  await act(async () => {
    svg.dispatchEvent(new m.dom.window.KeyboardEvent("keydown", { key: ".", bubbles: true }));
  });
  const first = m.container.querySelector(".plot-readout")!.textContent ?? "";
  assert.match(first, /\(/);
  await act(async () => {
    svg.dispatchEvent(new m.dom.window.KeyboardEvent("keydown", { key: ".", bubbles: true }));
  });
  const second = m.container.querySelector(".plot-readout")!.textContent ?? "";
  assert.notEqual(second, first);
  await m.cleanup();
});

test("10. GeometryView throws CannotDraw when no point has a usable position (not while streaming)", async () => {
  const bad: Geometry = { component: "geometry", title: "Bad", axes: true, note: null, shapes: [], points: [pt("A", NaN, 0)] };
  let caught: unknown = null;
  class Catch extends Component<{ children: ReactNode }, { err: boolean }> {
    state = { err: false };
    static getDerivedStateFromError(e: unknown) { caught = e; return { err: true }; }
    render() { return this.state.err ? null : this.props.children; }
  }
  const m1 = await mount(<Catch><GeometryView spec={bad} streaming={false} /></Catch>);
  assert.ok(caught instanceof CannotDraw);
  await m1.cleanup();

  const m2 = await mount(<GeometryView spec={bad} streaming />);
  await m2.cleanup();
});

test("11. geometry.ts solve ignores stale dragged spot when point rule is fixed", () => {
  const spec: Geometry = { component: "geometry", title: "G", axes: false, note: null, shapes: [], points: [pt("A", 1, 2, "fixed")] };
  const res = solve(spec, new Map([["A", [99, 99]]]));
  assert.deepEqual(res.spots.get("A"), [1, 2]);
});

test("12. Plane Numbers hides x numbers that overlap flipped y numbers", async () => {
  const place = placeIn({ x0: 0, x1: 10, y0: -1000, y1: 1000 }, 500, 400);
  const m = await mount(<svg><Numbers place={place} /></svg>);
  const texts = [...m.container.querySelectorAll("text")];
  const yTexts = texts.filter((t) => t.getAttribute("text-anchor") === "start");
  assert.ok(yTexts.length > 0);
  const maxYRight = Math.max(...yTexts.map((t) => Number(t.getAttribute("x")) + t.textContent!.length * 8));
  const xTexts = texts.filter((t) => t.getAttribute("text-anchor") === "middle");
  for (const xt of xTexts) {
    const cx = Number(xt.getAttribute("x"));
    const half = (xt.textContent!.length * 8) / 2 + 4;
    assert.ok(cx - half >= maxYRight || cx + half <= 0, `x label "${xt.textContent}" at ${cx} overlaps y labels`);
  }
  await m.cleanup();
});

test("13 & 15. DiagramView passes shiftKey to toggle and saves spots under latest visual id", async () => {
  const got: Array<[string, boolean | undefined]> = [];
  const spec = { component: "diagram" as const, title: "D", mermaid: "flowchart LR\n  A --> B" };
  const m = await mount(
    <PickContext.Provider value={{ id: "d1", picked: [], marked: [], toggle: (n, r) => got.push([n, r]) }}>
      <DiagramView spec={spec} streaming={false} />
    </PickContext.Provider>,
  );
  await act(async () => { await new Promise((r) => setTimeout(r, 1500)); });
  const node = m.container.querySelector(".diagram-svg g.node");
  assert.ok(node, "mermaid rendered node");
  await act(async () => {
    node.dispatchEvent(new m.dom.window.MouseEvent("click", { shiftKey: true, bubbles: true }));
  });
  assert.equal(got[0]?.[1], true);
  await m.rerender(
    <PickContext.Provider value={{ id: "d2", picked: [], marked: [], toggle: (n, r) => got.push([n, r]) }}>
      <DiagramView spec={spec} streaming={false} />
    </PickContext.Provider>,
  );
  await m.cleanup();
  assert.ok(recall("diagram-d2") !== undefined);
});

test("14. DiagramView theme variables give >= 4.5:1 contrast for gantt active/critical and pie slices", () => {
  const lum = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
    .map((v) => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; })
    .reduce((n, v, i) => n + v * [0.2126, 0.7152, 0.0722][i], 0);
  const contrast = (a: string, b: string) => { const [p, q] = [lum(a), lum(b)]; return (Math.max(p, q) + 0.05) / (Math.min(p, q) + 0.05); };
  for (const mode of ["light", "dark"] as const) {
    const v = look(CHART_COLORS[mode]) as Record<string, string>;
    assert.ok(contrast(v.activeTaskBkgColor, v.taskTextDarkColor) >= 4.5, `${mode} activeTask`);
    assert.ok(contrast(v.critBkgColor, v.taskTextColor) >= 4.5, `${mode} critTask`);
    for (let i = 1; i <= 12; i++) {
      assert.ok(contrast(v[`pie${i}`], v.pieSectionTextColor) >= 4.5, `${mode} pie${i}`);
    }
  }
});
