import { after, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { act, type ReactNode } from "react";
import type { Root } from "react-dom/client";

const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost/" });
(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

let mockWidth = 800;
let reducedMotion = false;
const motionListeners = new Set<(e: MediaQueryListEvent) => void>();
let rafCount = 0;

Object.defineProperty(dom.window.HTMLElement.prototype, "clientWidth", {
  configurable: true,
  get() { return mockWidth; },
});

const stubCtx = {
  font: "",
  measureText: (t: string) => ({ width: t.length * 8 }),
  setTransform() {},
  clearRect() {},
  translate() {},
  rotate() {},
  scale() {},
  drawImage() {},
  getImageData: () => ({ data: new Uint8ClampedArray(9 * 9 * 4) }),
};
let allowCtx = true;
dom.window.HTMLCanvasElement.prototype.getContext = function () {
  return allowCtx ? (stubCtx as never) : null;
};

class ResizeObs { observe() {} disconnect() {} }
class IntersectObs { observe() {} disconnect() {} }

const matchMedia = () => ({
  get matches() { return reducedMotion; },
  addEventListener: (_: string, fn: (e: MediaQueryListEvent) => void) => motionListeners.add(fn),
  removeEventListener: (_: string, fn: (e: MediaQueryListEvent) => void) => motionListeners.delete(fn),
});

Object.assign(globalThis, {
  window: dom.window,
  document: dom.window.document,
  DOMParser: dom.window.DOMParser,
  XMLSerializer: dom.window.XMLSerializer,
  HTMLElement: dom.window.HTMLElement,
  SVGElement: dom.window.SVGElement,
  HTMLInputElement: dom.window.HTMLInputElement,
  DOMPoint: class {
    x: number; y: number;
    constructor(x = 0, y = 0) { this.x = x; this.y = y; }
    matrixTransform() { return this; }
  },
  ResizeObserver: ResizeObs,
  IntersectionObserver: IntersectObs,
  matchMedia,
  requestAnimationFrame: () => ++rafCount,
  cancelAnimationFrame: () => {},
});
Object.defineProperty(dom.window, "matchMedia", { value: matchMedia, configurable: true });
Object.defineProperty(dom.window, "innerHeight", { value: 900, configurable: true });

const { createRoot } = await import("react-dom/client");   // after the page is there, or React takes this for an old browser
const { cleanPart, inTheme, partAt, spotOf, spread, stageSize } = await import("../src/components/picture.ts");
const { posesAt, targetsOf, timesOf } = await import("../src/components/scene.ts");
const { Stage } = await import("../src/components/Stage.tsx");
const { default: DrawingView } = await import("../src/components/DrawingView.tsx");
const { default: AnimationView } = await import("../src/components/AnimationView.tsx");
const { PickContext } = await import("../src/pick.ts");
const { CHART_COLORS } = await import("../src/theme.ts");
const { keep, onStill, recall } = await import("../src/motion.ts");
const { buildSrcDoc } = await import("../src/sandbox-doc.ts");

function render(node: ReactNode): { container: HTMLElement; unmount: () => void } {
  const container = document.createElement("div");
  document.body.appendChild(container);
  let root: Root;
  act(() => { root = createRoot(container); root.render(node); });
  return {
    container,
    unmount: () => { act(() => { root.unmount(); }); container.remove(); },
  };
}

function fire(el: Element, type: string, init: Record<string, unknown> = {}) {
  act(() => {
    const ev = type === "keydown"
      ? new dom.window.KeyboardEvent(type, { bubbles: true, cancelable: true, ...init })
      : type === "focus"
        ? new dom.window.FocusEvent("focusin", { bubbles: true, ...init })
        : new dom.window.MouseEvent(type, { bubbles: true, cancelable: true, ...init });
    el.dispatchEvent(ev);
  });
}

beforeEach(() => {
  mockWidth = 800;
  reducedMotion = false;
  motionListeners.clear();
  allowCtx = true;
  rafCount = 0;
});

after(() => dom.window.close());

test("cleanPart strips hostile markup, preserves safe prefixes, mpath, local href, transform-origin, and markers", () => {
  const box = '<rect width="9" height="9"/>';
  for (const hostile of [
    "<script>alert(1)</script>",
    '<image href="https://x.example/a.png"/>',
    '<foreignObject><img src="x" onerror="alert(1)"/></foreignObject>',
    '<rect onload="alert(1)" fill="url(https://x.example/b)"/>',
    '<rect style="fill:u\\72l(https://x.example/d)"/>',
    '<h:script xmlns:h="http://www.w3.org/1999/xhtml">alert(1)</h:script>',
    '<animate attributeName="href" to="https://x.example/e"/>',
  ]) {
    const out = cleanPart(hostile + box, 100, 100)?.moving ?? "";
    assert.doesNotMatch(out, /script|x\.example|onload|onerror|foreignObject|image /i, hostile);
  }
  assert.equal(cleanPart("<rect", 100, 100), null);

  const prefixed = cleanPart('<svg:path xmlns:svg="http://www.w3.org/2000/svg" d="M0 0 L10 10" transform-origin="center"/>', 100, 100);
  assert.ok(prefixed);
  assert.match(prefixed.moving, /path/);
  assert.match(prefixed.moving, /transform-origin="center"/);

  const mpath = cleanPart('<path id="p" d="M0 0 L5 5"/><circle r="2"><animateMotion dur="1s"><mpath href="#p"/><mpath xlink:href="https://x.example/bad"/></animateMotion></circle>', 100, 100);
  assert.ok(mpath);
  assert.match(mpath.moving, /mpath[^>]*href="#p"/);
  assert.doesNotMatch(mpath.moving, /x\.example/);
  assert.doesNotMatch(mpath.still, /mpath|animateMotion/);

  const marked = cleanPart('<defs><marker id="arr" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse" markerUnits="strokeWidth"><path d="M0 0 L10 5 L0 10 Z"/></marker></defs><path d="M0 0 L20 0" marker-end="url(#arr)" marker-start="url(https://x.example/m)"/>', 100, 100);
  assert.ok(marked);
  assert.match(marked.moving, /<marker[^>]*refX="8"/);
  assert.match(marked.moving, /marker-end="url\(#arr\)"/);
  assert.doesNotMatch(marked.moving, /marker-start/);
});

test("inTheme resolves nested-paren var() fallbacks and maps --quiet to muted", () => {
  const out = decodeURIComponent(inTheme('<rect fill="var(--ink, rgb(0, 0, 0))" stroke="var(--quiet)"/>', CHART_COLORS.light));
  assert.equal(out, `data:image/svg+xml,<rect fill="${CHART_COLORS.light.text}" stroke="${CHART_COLORS.light.muted}"/>`);
});

test("spread clamps within bounds, stageSize clamps bad dimensions, and spotOf guards non-finite coordinates", () => {
  const dots = spread([[2, 2], [2, 2], [2, 2]], 25, { minX: 13, maxX: 100, minY: 13 });
  for (const [x, y] of dots) {
    assert.ok(x >= 13 && x <= 100, `x=${x}`);
    assert.ok(y >= 13, `y=${y}`);
  }
  assert.deepEqual(stageSize(0, 500), [800, 500]);
  assert.deepEqual(stageSize(Number.NaN, 400), [800, 500]);
  assert.deepEqual(stageSize(640, 480), [640, 480]);
  assert.deepEqual(spotOf({ name: "A", svg: "<rect/>", x: Number.NaN, y: null, note: null }, 800, 500), [400, 250]);
});

test("partAt handles null context, decode failures without unhandled rejections, and caches decoded images", async () => {
  allowCtx = false;
  assert.equal(await partAt([5, 5], [{ url: "data:image/svg+xml,<svg/>", spot: [0, 0], pose: { x: 0, y: 0, rotate: 0, scale: 1, scaleY: 1, opacity: 1 } }], 100, 100), -1);

  allowCtx = true;
  let decodes = 0;
  class MockImage {
    src = "";
    decode() {
      decodes++;
      return this.src.includes("bad") ? Promise.reject(new Error("bad svg")) : Promise.resolve();
    }
  }
  (globalThis as Record<string, unknown>).Image = MockImage;
  const pose = { x: 0, y: 0, rotate: 0, scale: 1, scaleY: 1, opacity: 1 };
  assert.equal(await partAt([5, 5], [{ url: "data:image/svg+xml,good", spot: [0, 0], pose }, { url: "data:image/svg+xml,bad", spot: [0, 0], pose }], 100, 100), -1);
  assert.equal(decodes, 2);
  await partAt([5, 5], [{ url: "data:image/svg+xml,good", spot: [0, 0], pose }], 100, 100);
  assert.equal(decodes, 2);
});

test("scene.ts handles overlapping moves, moves past 30s, duplicate part names, and smooth along entry", () => {
  const move = (part: string, more = {}) => ({ part, x: null, y: null, rotate: null, scale: null, scale_y: null, opacity: null, along: null, start: 0, seconds: 1, ...more });
  const spec = {
    parts: [{ name: "Wheel", svg: "<circle/>", x: 10, y: 10, note: null }, { name: "Wheel", svg: "<circle/>", x: 50, y: 10, note: null }],
    steps: [{
      caption: "Move",
      moves: [
        move("Wheel (1)", { x: 100, start: 0, seconds: 1 }),
        move("Wheel (1)", { x: 200, start: 0.5, seconds: 1 }),
        move("Wheel (2)", { x: 100, start: 0, seconds: 2 }),
        move("Wheel (2)", { x: 40, start: 0.2, seconds: 0.5 }),
      ],
    }],
  };
  assert.equal(targetsOf(spec)(move("Wheel (2)")), 1);
  assert.equal(targetsOf(spec)(move("Wheel")), 0);

  const atHalf = posesAt(spec, [[10, 10], [50, 10]], 0, 0.5, () => null)[0].x;
  const atMid = posesAt(spec, [[10, 10], [50, 10]], 0, 1.0, () => null)[0].x;
  assert.ok(Math.abs(atHalf - 50) < 1e-6);
  assert.ok(Math.abs(atMid - 125) < 1e-6);
  assert.equal(posesAt(spec, [[10, 10], [50, 10]], 0, 2.0, () => null)[1].x, 100);

  const longSteps = [{ caption: "Long", moves: [move("Wheel", { x: 100, start: 20, seconds: 20 })] }, { caption: "Next", moves: [] }];
  const times = timesOf(longSteps);
  assert.equal(times[0].motion, 40);
  const longPose = posesAt({ parts: spec.parts, steps: longSteps }, [[10, 10], [50, 10]], 0, 40, () => null)[0];
  assert.equal(longPose.x, 100);

  const alongScene = {
    parts: [{ name: "Ball", svg: "<circle/>", x: 10, y: 10, note: null }],
    steps: [
      { caption: "First", moves: [move("Ball", { x: 40, y: 0, seconds: 1 })] },
      { caption: "Along", moves: [move("Ball", { along: "M 100 100 L 200 100", seconds: 1 })] },
    ],
  };
  const curve = (_: string, s: number): [number, number] => [100 + 100 * s, 100];
  const entry = posesAt(alongScene, [[10, 10]], 1, 0, curve)[0];
  assert.deepEqual([entry.x, entry.y], [40, 0]);
  const end = posesAt(alongScene, [[10, 10]], 1, 1, curve)[0];
  assert.deepEqual([end.x, end.y], [190, 90]);
});

test("Stage hides zero-opacity labels, wraps long words, clamps mobile dots and leaders, and expands in fullscreen", async () => {
  const picked: string[] = [];
  const spec = {
    title: "Test",
    alt: "Diagram",
    width: 800,
    height: 400,
    parts: [
      { name: "Pneumonoultramicroscopicsilicovolcanoconiosis", svg: '<rect x="10" y="10" width="50" height="50"/>', x: 50, y: 50, note: "Long word." },
      { name: "Visible", svg: '<rect x="100" y="100" width="50" height="50"/>', x: 200, y: 200, note: "Always shown." },
      { name: "Hidden", svg: '<circle cx="300" cy="200" r="10"/>', x: 300, y: 200, note: "Starts invisible." },
    ],
  };
  const poses = [
    { x: -900, y: 0, rotate: 0, scale: 1, scaleY: 1, opacity: 1 },
    { x: 0, y: 0, rotate: 0, scale: 1, scaleY: 1, opacity: 1 },
    { x: 0, y: 0, rotate: 0, scale: 1, scaleY: 1, opacity: 0 },
  ];
  const { container, unmount } = render(
    <PickContext.Provider value={{ picked, marked: [], toggle: (n) => picked.push(n) }}>
      <Stage spec={spec} streaming={false} poses={poses} moving={false} />
    </PickContext.Provider>
  );
  const labels = [...container.querySelectorAll(".stage-name")];
  assert.equal(labels.length, 2);
  assert.ok(!labels.some((l) => l.textContent?.includes("Hidden")));

  const longTag = labels[0];
  assert.ok(longTag.querySelectorAll("text").length > 1);
  assert.equal(longTag.querySelector(".stage-halo")?.getAttribute("pointer-events"), "none");
  assert.equal(longTag.querySelector(".stage-lead")?.getAttribute("pointer-events"), "none");
  assert.equal(longTag.querySelector(".stage-end")?.getAttribute("pointer-events"), "none");

  const leadD = longTag.querySelector(".stage-lead")!.getAttribute("d")!;
  const nums = leadD.match(/-?\d+(\.\d+)?/g)!.map(Number);
  const [edgeX, , elbowX, , endX] = nums;
  const textAnchor = longTag.querySelector("text")!.getAttribute("text-anchor");
  if (textAnchor === "end") assert.ok(elbowX >= edgeX && endX >= edgeX);
  else assert.ok(elbowX <= edgeX && endX <= edgeX);

  fire(labels[1], "click");
  assert.deepEqual(picked, ["Visible"]);
  unmount();

  mockWidth = 340;
  const mobile = render(
    <PickContext.Provider value={{ picked: [], marked: [], toggle: () => {} }}>
      <Stage spec={{
        title: "M", alt: "M", width: 340, height: 200,
        parts: Array.from({ length: 6 }, (_, i) => ({ name: `P${i}`, svg: "<circle r='5'/>", x: 10, y: 195, note: null })),
      }} streaming={false} moving={false} />
    </PickContext.Provider>
  );
  const svg = mobile.container.querySelector("svg.stage")!;
  assert.ok(Number(svg.getAttribute("height")) >= 200);
  for (const c of mobile.container.querySelectorAll(".stage-dot circle")) {
    const cx = Number(c.getAttribute("cx"));
    const cy = Number(c.getAttribute("cy"));
    assert.ok(cx >= 13 && cx <= 327 && cy >= 13 && cy <= Number(svg.getAttribute("height")) - 13);
  }
  mobile.unmount();

  mockWidth = 1000;
  const big = render(
    <div>
      <PickContext.Provider value={{ picked: [], marked: [], big: true }}>
        <Stage spec={{ title: "Big", alt: "Big", width: 400, height: 400, parts: [{ name: "A", svg: "<rect width='10' height='10'/>", x: 100, y: 100, note: null }] }} streaming={false} moving={false} />
      </PickContext.Provider>
    </div>
  );
  assert.ok(Number(big.container.querySelector("svg.stage")!.getAttribute("height")) > 900 * 0.6);
  big.unmount();
});

test("a press before the picture is laid out does nothing, and one on a detail without a name picks what is under it", async () => {
  let toggled = "";
  const spec = {
    title: "Cover", alt: "Cover", width: 100, height: 100,
    parts: [
      { name: "Back", svg: '<rect width="50" height="50"/>', x: 20, y: 20, note: null },
      { name: null, svg: '<rect width="50" height="50"/>', x: null, y: null, note: null },
    ],
  };
  const { container, unmount } = render(
    <PickContext.Provider value={{ picked: [], marked: [], toggle: (n) => { toggled = n; } }}>
      <Stage spec={spec} streaming={false} moving={false} />
    </PickContext.Provider>
  );
  const innerSvg = container.querySelector("svg.stage > svg") as SVGSVGElement;
  innerSvg.getScreenCTM = () => null;
  fire(innerSvg, "click");
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(toggled, "");

  stubCtx.getImageData = () => ({ data: new Uint8ClampedArray([0, 0, 0, 255]) });
  innerSvg.getScreenCTM = (() => ({ a: 1, b: 0, c: 0, d: 1, inverse: () => ({}) })) as unknown as () => DOMMatrix;
  fire(innerSvg, "click");
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(toggled, "Back");
  stubCtx.getImageData = () => ({ data: new Uint8ClampedArray(9 * 9 * 4) });
  unmount();
});

test("DrawingView checks sanitized SVG for animations and listens for prefers-reduced-motion changes", () => {
  const rejected = render(
    <DrawingView streaming={false} spec={{
      component: "drawing", title: "D", alt: "D", width: 200, height: 200,
      parts: [
        { name: "Base", svg: "<rect width='10' height='10'/>", x: 10, y: 10, note: null },
        { name: "Bad", svg: "<script><animate attributeName='x' to='5'/></script>", x: null, y: null, note: null },
      ],
    }} />
  );
  assert.equal(rejected.container.querySelector(".plane-zoom"), null);
  rejected.unmount();

  const animated = render(
    <DrawingView streaming={false} spec={{
      component: "drawing", title: "D", alt: "D", width: 200, height: 200,
      parts: [{ name: "Ball", svg: "<circle r='5'><animate attributeName='cx' to='50' dur='1s'/></circle>", x: 10, y: 10, note: null }],
    }} />
  );
  const btn = animated.container.querySelector(".plane-zoom button")!;
  assert.equal(btn.textContent, "Hold still");
  act(() => {
    reducedMotion = true;
    for (const fn of motionListeners) fn({ matches: true } as MediaQueryListEvent);
  });
  assert.equal(btn.textContent, "Let it move");
  animated.unmount();
});

test("AnimationView fixes slider step, live captions, paused stepping, keyboard scrubbing, empty steps, and looping label", () => {
  const anim = {
    component: "animation" as const,
    title: "Anim",
    alt: "Anim",
    width: 400,
    height: 300,
    loop: true,
    parts: [{ name: "Ball", svg: "<circle r='5'/>", x: 10, y: 10, note: null }],
    steps: [
      { caption: "Step one caption.", moves: [{ part: "Ball", x: 50, y: null, rotate: null, scale: null, scale_y: null, opacity: null, along: null, start: 0, seconds: 1.555 }] },
      { caption: "Step two caption.", moves: [{ part: "Ball", x: 100, y: null, rotate: null, scale: null, scale_y: null, opacity: null, along: null, start: 0, seconds: 1 }] },
    ],
  };
  const { container, unmount } = render(<AnimationView spec={anim} streaming={false} />);
  const slider = container.querySelector<HTMLInputElement>("input[type=range]")!;
  assert.equal(slider.getAttribute("step"), "any");

  const live = container.querySelector("[aria-live]")!;
  assert.equal(live.getAttribute("aria-live"), "polite");
  assert.equal(live.textContent, "Step one caption.");

  const buttons = [...container.querySelectorAll(".scene-bar button")];
  const [playBtn, backBtn, nextBtn] = buttons;
  fire(nextBtn, "click");
  assert.equal(live.textContent, "Step two caption.");
  assert.equal(live.getAttribute("aria-live"), "polite");
  assert.equal(playBtn.getAttribute("aria-label"), "Pause", "one step plays, then it stops by itself");

  fire(backBtn, "click");
  assert.equal(live.textContent, "Step one caption.");
  assert.equal(backBtn.getAttribute("aria-disabled"), "true");

  fire(slider, "keydown", { key: "End" });
  assert.equal(playBtn.getAttribute("aria-label"), "Play");
  assert.equal(live.textContent, "Step two caption.");

  fire(slider, "keydown", { key: "Home" });
  fire(slider, "keydown", { key: "ArrowRight" });
  assert.equal(Number(slider.value), 0.5);
  fire(slider, "keydown", { key: "PageUp" });
  assert.equal(live.textContent, "Step two caption.");
  unmount();

  rafCount = 0;
  const empty = render(<AnimationView spec={{ ...anim, steps: [] }} streaming={false} />);
  assert.match(empty.container.textContent ?? "", /no steps to play/i);
  assert.equal(rafCount, 0);
  empty.unmount();
});

test("motion.ts caps kept cache and notifies onStill; sandbox-doc.ts aligns --quiet and --page tokens", () => {
  for (let i = 0; i < 210; i++) keep(`k-${i}`, i);
  assert.equal(recall("k-0"), undefined);
  assert.equal(recall("k-209"), 209);

  let seen: boolean | null = null;
  const stop = onStill((c) => { seen = c; });
  for (const fn of motionListeners) fn({ matches: true } as MediaQueryListEvent);
  assert.equal(seen, true);
  stop();

  const doc = buildSrcDoc("<p>hi</p>", "dark");
  assert.match(doc, /--quiet:#a8a196/);
  assert.match(doc, /--page:#1e1c1a/);
});
