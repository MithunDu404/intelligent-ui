import { test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { Component, act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { prerenderToNodeStream } from "react-dom/static";
import { readFormula } from "../src/formula.ts";
import { CannotDraw } from "../src/kinds.ts";
import { PickContext } from "../src/pick.ts";
import { areaUnder, marksAlong, plainNumber, slopeAt, tracePath, tracePieces, zoomAt, type XY } from "../src/components/plane-math.ts";
import { firstFrame, marksAt, piecesOf, readPlot, troubles } from "../src/components/plot-read.ts";
import { far, solve } from "../src/components/geometry.ts";
import { Numbers, placeIn } from "../src/components/Plane.tsx";
import PlotView from "../src/components/PlotView.tsx";
import GeometryView from "../src/components/GeometryView.tsx";
import type { Geometry, Plot } from "../src/visual-spec.gen.ts";

const close = (a: number, b: number, eps = 1e-5) => assert.ok(Math.abs(a - b) <= eps, `expected ${a} ≈ ${b}`);
const curve = (formula: string, more = {}) => ({ label: null, kind: "y" as const, formula, formula_y: null, start: null, end: null, dashed: false, ...more });
const plot = (curves: Plot["curves"], more: Partial<Plot> = {}): Plot => ({ component: "plot", title: "P", x_label: null, y_label: null, x_min: -5, x_max: 5, y_min: null, y_max: null, curves, marks: null, sliders: null, ...more });
const pt = (name: string, x: number, y: number, rule: Geometry["points"][number]["rule"] = "free", of: string[] = []) => ({ name, x, y, rule, of });

async function html(el: React.ReactElement) {
  const { prelude } = await prerenderToNodeStream(el);
  let out = ""; for await (const c of prelude) out += c; return out;
}

async function mount(el: React.ReactElement, width = 600) {
  const dom = new JSDOM("<!doctype html><html><body><div id='root'></div></body></html>", { url: "http://localhost/" });
  const prev = {
    window: globalThis.window, document: globalThis.document,
    HTMLElement: globalThis.HTMLElement, SVGElement: globalThis.SVGElement, ResizeObserver: globalThis.ResizeObserver,
    PointerEvent: (globalThis as any).PointerEvent, requestAnimationFrame: globalThis.requestAnimationFrame, cancelAnimationFrame: globalThis.cancelAnimationFrame,
  };
  Object.assign(globalThis, {
    window: dom.window, document: dom.window.document,
    HTMLElement: dom.window.HTMLElement, SVGElement: dom.window.SVGElement,
    PointerEvent: dom.window.MouseEvent,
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
  (dom.window.Element.prototype as any).setPointerCapture = () => {};
  (dom.window.HTMLCanvasElement.prototype as any).getContext = () => ({ font: "", measureText: (t: string) => ({ width: t.length * 8 }) });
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

test("D1: even-pole asymptotes split across the pole", () => {
  assert.equal(tracePieces((x) => 1 / (x - 0.1234) ** 2, -5, 5, 700, 10).length, 2);
  assert.equal(tracePieces((x) => 1 / (x * x), -5, 5, 701, 10).length, 2);
  assert.equal(tracePieces((x) => 1 / Math.cos(x) ** 2, -5, 5, 700, 10).length, 5);
  assert.equal(tracePieces((x) => 1 / (x - 0.7501) ** 2, 0, 1, 10, 10).length, 2);
});

test("D2: parametric and polar curves split across poles and asymptotes", () => {
  const polarTan = tracePath((t) => [Math.tan(t) * Math.cos(t), Math.tan(t) * Math.sin(t)], 0, 2 * Math.PI, 900, 10);
  assert.equal(polarTan.length, 3);
  assert.ok(polarTan.flat().every(([, y]) => Math.abs(y) < 1e6));
  const paramPole = tracePath((t) => [1 / (t - 1), t], 0, 2, 200, 10);
  assert.equal(paramPole.length, 2);
});

test("D4 & D5 & Di8: geometry handles collinear/coincident points, on_circle center, cycles, and topo order", () => {
  const outOfOrder: Geometry = {
    component: "geometry", title: "G", axes: false, note: null, shapes: [],
    points: [
      pt("M", 0, 0, "midpoint", ["A", "B"]),
      pt("Q", 0, 0, "on_circle", ["O", "A"]),
      pt("O", 0, 0),
      pt("A", 4, 0),
      pt("B", 0, 4),
    ],
  };
  const solved = solve(outOfOrder, new Map([["Q", [0, 0]]]));
  assert.deepEqual(solved.lost, []);
  assert.deepEqual(solved.spots.get("M"), [2, 2]);
  close(far(solved.spots.get("Q")!, [0, 0]), 4);

  const deg: Geometry = {
    component: "geometry", title: "D", axes: false, note: null, shapes: [],
    points: [
      pt("A", 0, 0), pt("B", 2, 0), pt("C", 4, 0), pt("D", 0, 1), pt("E", 2, 1),
      pt("CC", 0, 0, "circumcenter", ["A", "B", "C"]),
      pt("OC", 0, 0, "orthocenter", ["A", "B", "C"]),
      pt("MT", 0, 0, "meet", ["A", "B", "D", "E"]),
      pt("FT", 0, 0, "foot", ["C", "A", "A"]),
      pt("IC", 0, 0, "incenter", ["A", "A", "A"]),
      pt("CY1", 0, 0, "midpoint", ["CY2", "A"]),
      pt("CY2", 0, 0, "midpoint", ["CY1", "B"]),
    ],
  };
  const r = solve(deg, new Map());
  for (const name of ["CC", "OC", "MT", "FT", "IC", "CY1", "CY2"]) assert.ok(r.lost.includes(name), name);
  assert.deepEqual(r.parallel, ["MT"]);
  assert.equal(r.spots.has("MT"), false);
  assert.equal(r.spots.has("CC"), false);
});

test("D7 & D8: areaUnder and slopeAt handle singularities, poles, jumps, and bounds", () => {
  close(areaUnder((x) => 1 / Math.sqrt(x), 0, 1), 2, 1e-4);
  close(areaUnder((x) => x * Math.log(x), 0, 1), -0.25, 1e-4);
  assert.ok(Number.isNaN(areaUnder((x) => 1 / x, -1, 2)));
  assert.ok(Number.isNaN(areaUnder((x) => 1 / x, 0, 1)));
  assert.ok(Number.isNaN(areaUnder((x) => 1 / (x * x), -1, 1)));
  assert.ok(Number.isNaN(areaUnder(Math.sqrt, -1, 1)));
  close(areaUnder(Math.floor, 0, 3), 3, 0.05);

  close(slopeAt((x) => x * Math.sqrt(x), 0), 0, 5e-3);
  assert.ok(Number.isNaN(slopeAt(Math.sqrt, 0)));
  assert.ok(Number.isNaN(slopeAt(Math.floor, 1)));
  assert.ok(Number.isNaN(slopeAt(Math.abs, 0)));

  const spec = plot([curve("x^2", { start: 0, end: 4 })], {
    marks: [
      { kind: "area", curve: 1, x: "3", to: "0", y: null, label: null },
      { kind: "area", curve: 1, x: "-1", to: "2", y: null, label: "Out" },
      { kind: "tangent", curve: 1, x: "0", to: null, y: null, label: "Edge" },
    ],
  });
  const ms = marksAt(readPlot(spec), {});
  assert.equal(ms[0].text, "area 9");
  assert.equal(ms[1].text, "Out: has no value");
  assert.equal(ms[2].text, "Edge: slope 0");
});

test("a steep curve still has a slope at its top, and a corner has none", () => {
  close(slopeAt((x) => -50000 * (x - 3) ** 2 + 9, 3), 0, 1e-3);
  close(slopeAt((x) => Math.sin(1000 * x), Math.PI / 2000), 0, 1e-3);
  assert.ok(Number.isNaN(slopeAt(Math.abs, 0)) && Number.isNaN(slopeAt(Math.cbrt, 0)));
});

test("D9 & D10 & D11 & Di10: bounds guarding, slider clamping, polar extent, and reserved names", () => {
  const bad = readPlot(plot([curve("x")], {
    x_min: 5, x_max: 2, y_min: 3, y_max: 1,
    sliders: [
      { name: "a", label: null, min: 0, max: 5, step: 1, value: 99 },
      { name: "b", label: null, min: 5, max: 2, step: -1, value: 3 },
      { name: "e", label: null, min: 1, max: 5, step: 1, value: 2 },
      { name: "x", label: null, min: 1, max: 5, step: 1, value: 2 },
    ],
    marks: [{ kind: "point", curve: 0, x: "1", to: null, y: null, label: "Zero" }],
  }));
  assert.equal(bad.start.a, 5);
  assert.ok(!("e" in bad.start) && !("x" in bad.start));
  const msg = troubles(bad).join("; ");
  const turned = firstFrame(plot([curve("x")], { x_min: 5, x_max: 2 }), bad, 800, 400);
  assert.deepEqual([turned.x0, turned.x1], [2, 5], "a range the wrong way round is turned round");
  assert.match(msg, /slider b/);
  assert.match(msg, /reserved/);
  assert.match(msg, /Zero: it has no curve/);

  const ellipse = plot([curve("20 cos(t)", { kind: "parametric", formula_y: "2 sin(t)" })]);
  const f = firstFrame(ellipse, readPlot(ellipse), 800, 400);
  assert.ok(f.x0 <= -19 && f.x1 >= 19);

  approxVal(readFormula("2e", ["e"]).at({ e: 9 }), 2 * Math.E);
  approxVal(readFormula("asin(x)", ["a", "x"]).at({ a: 9, x: 0.5 }), Math.asin(0.5));
});
function approxVal(a: number, b: number) { close(a, b, 1e-9); }

test("D12: nested abs implicit multiplication and x(t)/y(t) prefixes", () => {
  assert.equal(readFormula("|2|x||", ["x"]).at({ x: -3 }), 6);
  assert.equal(readFormula("|2| x |y|", ["x", "y"]).at({ x: -2, y: -3 }), -12);
  assert.equal(readFormula("x(t) = cos(t)", ["t"]).at({ t: 0 }), 1);
  assert.equal(readFormula("y(t) = sin(t)", ["t"]).at({ t: 0 }), 0);
});

test("D14 & D15: plainNumber precision, scientific minus and Plane left-margin flip", async () => {
  assert.deepEqual(marksAlong(1000, 1000.005, 6).map((m) => m.text).slice(0, 3), ["1000", "1000.001", "1000.002"]);
  assert.equal(plainNumber(-1e-7), "−1e−7");
  const place = placeIn({ x0: -36, x1: 464, y0: -1000, y1: 1000 }, 500, 400);
  const m = await mount(<svg><Numbers place={place} /></svg>);
  assert.ok(m.container.querySelector("text[text-anchor=start]"));
  await m.cleanup();
});

test("Di4 & Di5: adaptive sampling and parametric/polar marks", () => {
  const highFreq = tracePieces((x) => Math.sin(50 * x), -5, 5, 400, 2);
  assert.equal(highFreq.length, 1);
  assert.ok(highFreq[0].length > 500);

  const spec = plot([curve("2", { kind: "polar" }), curve("cos(t)", { kind: "parametric", formula_y: "sin(t)" })], {
    marks: [
      { kind: "point", curve: 1, x: "0", to: null, y: null, label: null },
      { kind: "tangent", curve: 1, x: "0", to: null, y: null, label: null },
      { kind: "area", curve: 1, x: "0", to: "pi", y: null, label: null },
      { kind: "tangent", curve: 2, x: "pi/2", to: null, y: null, label: null },
    ],
  });
  const ms = marksAt(readPlot(spec), {});
  assert.equal(ms[0].text, "(2, 0)");
  assert.equal(ms[1].text, "vertical tangent");
  close(Number(ms[2].text.replace("area ", "")), 2 * Math.PI, 1e-3);
  close(ms[3].slope!, 0, 1e-4);
});

test("D6 & Di1 & Di2 & Di7 & Di11 & Di12: PlotView DOM interactions, wheel/keyboard/touch, sliders, WCAG, streaming", async () => {
  const spec = plot([curve("a * x")], {
    sliders: [{ name: "a", label: null, min: 0, max: 4, step: 0.5, value: 1 }],
    marks: [{ kind: "tangent", curve: 1, x: "1", to: null, y: null, label: null }],
  });
  let pickedName = "";
  const m = await mount(
    <PickContext.Provider value={{ id: "p1", picked: [], marked: [], toggle: (n) => { pickedName = n; } }}>
      <PlotView spec={spec} streaming={false} />
    </PickContext.Provider>,
  );
  const svg = m.container.querySelector("svg.plane")!;
  assert.equal(svg.getAttribute("aria-hidden"), null);
  assert.equal(svg.getAttribute("tabindex"), "0");
  const readout = m.container.querySelector(".plot-readout")!;
  assert.equal(readout.getAttribute("aria-hidden"), null);
  assert.equal(readout.getAttribute("aria-live"), "polite");
  assert.match(m.container.querySelector("button[aria-label^='Closer']")!.getAttribute("aria-label")!, /^Closer/);

  const plainWheel = new m.dom.window.WheelEvent("wheel", { deltaY: -100, cancelable: true });
  svg.dispatchEvent(plainWheel);
  assert.equal(plainWheel.defaultPrevented, false);

  const ctrlWheel = new m.dom.window.WheelEvent("wheel", { deltaY: -100, ctrlKey: true, cancelable: true });
  await act(async () => { svg.dispatchEvent(ctrlWheel); });
  assert.equal(ctrlWheel.defaultPrevented, true);

  await act(async () => {
    svg.dispatchEvent(new m.dom.window.KeyboardEvent("keydown", { key: ",", bubbles: true }));
  });
  assert.match(readout.textContent ?? "", /x /);

  await act(async () => {
    const btn = m.container.querySelector(".plot-sliders b button") as HTMLButtonElement;
    btn.click();
  });
  const numInput = m.container.querySelector(".plot-sliders input[type='text']") as HTMLInputElement;
  await act(async () => {
    numInput.value = "pi/2";
    numInput.dispatchEvent(new m.dom.window.KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    numInput.dispatchEvent(new m.dom.window.FocusEvent("blur", { bubbles: true }));
  });
  assert.match(m.container.querySelector(".plot-sliders input[type='range']")!.getAttribute("value") ?? "", /1\.57/);

  await act(async () => {
    const dot = svg.querySelector("circle.plot-dot")!;
    const px = Number(dot.getAttribute("cx"));
    const py = Number(dot.getAttribute("cy"));
    svg.dispatchEvent(new m.dom.window.MouseEvent("pointerdown", { clientX: px, clientY: py, bubbles: true }));
    svg.dispatchEvent(new m.dom.window.MouseEvent("pointerup", { clientX: px, clientY: py, bubbles: true }));
  });
  assert.ok(pickedName.length > 0);
  await m.cleanup();

  // Di11: remount restores seen
  const m2 = await mount(
    <PickContext.Provider value={{ id: "p1", picked: [], marked: [] }}>
      <PlotView spec={spec} streaming={false} />
    </PickContext.Provider>,
  );
  assert.ok(m2.container.querySelector("button")?.textContent !== undefined);
  assert.match(m2.container.querySelector(".plane-zoom")!.textContent ?? "", /Reset/);
  await m2.cleanup();

  // D10: all-NaN curve throws CannotDraw when not streaming
  let caught: unknown = null;
  class Catch extends Component<{ children: ReactNode }, { err: boolean }> {
    state = { err: false };
    static getDerivedStateFromError(e: unknown) { caught = e; return { err: true }; }
    render() { return this.state.err ? null : this.props.children; }
  }
  const mBad = await mount(<Catch><PlotView spec={plot([curve("sqrt(-x^2 - 1)")])} streaming={false} /></Catch>);
  assert.ok(caught instanceof CannotDraw);
  await mBad.cleanup();
  // Di12: streaming with bad/partial numbers never produces NaN SVG attributes
  const streamOut = await html(<PlotView spec={plot([curve("sqrt(-x^2 - 1)")], { x_min: NaN, x_max: NaN })} streaming />);
  assert.doesNotMatch(streamOut, /NaN/);
});

test("D3 & D13 & Di3 & Di6 & Di9 & Di12: GeometryView keyboard on_circle, 180 angle, hit targets, snap, and streaming", async () => {
  const spec: Geometry = {
    component: "geometry", title: "G", axes: true, note: null,
    points: [pt("O", 0, 0, "fixed"), pt("P", 4, 0, "fixed"), pt("Q", 4, 0, "on_circle", ["O", "P"]), pt("F", 1.1, 1.1, "free"), pt("C", -4, 0, "fixed")],
    shapes: [
      { kind: "angle", points: ["P", "O", "C"], label: null, measure: true, dashed: false },
      { kind: "line", points: ["O", "O"], label: "Deg", measure: false, dashed: false },
    ],
  };
  let picked = "";
  const m = await mount(
    <PickContext.Provider value={{ id: "g1", picked: [], marked: [], toggle: (n) => { picked = n; } }}>
      <GeometryView spec={spec} streaming={false} />
    </PickContext.Provider>,
  );
  assert.ok(m.container.querySelector("path.geo-hit"), "angle arc has wider .geo-hit target");
  const qEl = [...m.container.querySelectorAll("g.geo-point")].find((g) => g.getAttribute("aria-label")?.includes("Point Q"))!;
  const beforeLabel = qEl.getAttribute("aria-label")!;
  await act(async () => {
    qEl.dispatchEvent(new m.dom.window.KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }));
  });
  assert.notEqual(qEl.getAttribute("aria-label"), beforeLabel);

  const oEl = [...m.container.querySelectorAll("g.geo-point")].find((g) => g.textContent === "O")!;
  await act(async () => {
    for (const type of ["pointerdown", "pointerup"]) oEl.dispatchEvent(new m.dom.window.MouseEvent(type, { bubbles: true }));
  });
  assert.equal(picked, "O");

  // Di12: streaming with incomplete point produces no NaN
  const streamGeo = await html(<GeometryView spec={{ component: "geometry", title: "S", axes: false, note: null, shapes: [], points: [pt("A", NaN, 0)] }} streaming />);
  assert.doesNotMatch(streamGeo, /NaN/);
  await m.cleanup();
});
