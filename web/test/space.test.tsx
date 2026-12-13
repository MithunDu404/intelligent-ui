import { test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { act, type ReactElement } from "react";
import { Box3, Mesh, MeshStandardMaterial, PerspectiveCamera, Scene, Vector3 } from "three";

const dom = new JSDOM("<!doctype html><body></body>", { url: "http://localhost/", pretendToBeVisual: true });
const w = dom.window as any;
Object.assign(globalThis, {
  window: w, document: w.document, HTMLElement: w.HTMLElement, SVGElement: w.SVGElement, Element: w.Element, Node: w.Node, location: w.location,
  innerHeight: 800, devicePixelRatio: 1, matchMedia: () => ({ matches: true, addEventListener() {}, removeEventListener() {} }),
  addEventListener: w.addEventListener.bind(w), removeEventListener: w.removeEventListener.bind(w), getComputedStyle: w.getComputedStyle.bind(w), IS_REACT_ACT_ENVIRONMENT: true,
  requestAnimationFrame: () => 0, cancelAnimationFrame() {},
  IntersectionObserver: class { observe() {} disconnect() {} },
  ResizeObserver: class { run: () => void; constructor(run: () => void) { this.run = run; } observe(el: Element) { Object.defineProperty(el, "clientWidth", { configurable: true, value: 700 }); this.run(); } disconnect() {} },
});
w.matchMedia = globalThis.matchMedia;
w.Element.prototype.setPointerCapture = () => {};

let cleared = 0;
let lost = false;
const glCtx = new Proxy({
  isContextLost: () => lost,
  MAX_VIEWPORT_DIMS: 0x0d3a,
  VERSION: 0x1f02,
  SHADING_LANGUAGE_VERSION: 0x8b8c,
  ACTIVE_UNIFORMS: 0x8b86,
  ACTIVE_ATTRIBUTES: 0x8b89,
  getParameter: (p: any) => (p === 0x1f02 ? "WebGL 2.0" : p === 0x8b8c ? "WebGL GLSL ES 3.00" : p === 0x0d3a ? [4096, 4096] : p === 0x846d || p === 0x846e ? [1, 1] : 16),
  getExtension: () => null,
  getSupportedExtensions: () => [],
  getContextAttributes: () => ({ alpha: true, antialias: true }),
  getShaderPrecisionFormat: () => ({ precision: 23, rangeMin: 127, rangeMax: 127 }),
  getShaderParameter: () => true,
  getProgramParameter: (_: any, p: number) => (p === 0x8b86 || p === 0x8b89 ? 0 : true),
  getError: () => 0,
  checkFramebufferStatus: () => 0x8cd5,
  createBuffer: () => ({}),
  createTexture: () => ({}),
  createFramebuffer: () => ({}),
  createRenderbuffer: () => ({}),
  createProgram: () => ({}),
  createShader: () => ({}),
  createVertexArray: () => ({}),
} as Record<string, any>, {
  get: (target, prop: string) => (prop in target ? target[prop] : /^[A-Z0-9_]+$/.test(prop) ? 0 : () => {}),
});
w.HTMLCanvasElement.prototype.getContext = function (kind: string) {
  if (kind === "2d") return { measureText: (t: string) => ({ width: t.length * 7 }), clearRect: () => { cleared++; }, drawImage: () => {} };
  return glCtx;
};

const { createRoot } = await import("react-dom/client");
const { CHART_COLORS } = await import("../src/theme.ts");
const { build, dispose, fade } = await import("../src/components/solids.ts");
const { layOut, lineOf, wordsOf } = await import("../src/components/network-layout.ts");
const { drawOn, getEngine } = await import("../src/components/engine.ts");
const { Space } = await import("../src/components/Space.tsx");
const { default: NetworkView } = await import("../src/components/NetworkView.tsx");
const { default: Scene3DView } = await import("../src/components/Scene3DView.tsx");

const c = CHART_COLORS.light;
const measure = (t: string) => t.length * 7;

async function mount(el: ReactElement) {
  const box = w.document.body.appendChild(w.document.createElement("div")) as HTMLElement;
  const root = createRoot(box);
  await act(async () => root.render(el));
  return { box, show: (next: ReactElement) => act(async () => root.render(next)), end: () => act(async () => { root.unmount(); box.remove(); }) };
}
const fire = (el: Element, type: string, more: object = {}) => act(async () => { el.dispatchEvent(Object.assign(new w.Event(type, { bubbles: true }), more)); });

const solid = (more: object) => ({
  kind: "sphere", name: "S", note: null, color: "c1", opacity: 1, at: { x: 0, y: 0, z: 0 },
  to: null, size: null, radius: 1, points: null, formula: null, turn: null, around: null, around_seconds: null, spin_seconds: null, ...more,
});
const scene = (solids: object[], more: object = {}) => ({ component: "scene3d", title: "T", alt: "A", axes: true, view: null, solids, ...more }) as never;

test("surface bounds, shifted formula, discontinuity skip, polygonOffset, coplanar hull", () => {
  const shifted = build(scene([solid({ kind: "surface", name: "Up", formula: "x^2 + y^2 + 12", size: { x: 2, y: 2, z: 0 } })]), c);
  assert.ok(shifted.box.min.z >= 11.9, `expected z >= 12, got ${shifted.box.min.z}`);
  const mesh = shifted.bodies[0].holder.children[0].children[0] as Mesh;
  assert.equal((mesh.material as MeshStandardMaterial).polygonOffset, true);
  dispose(shifted);

  const partial = build(scene([solid({ kind: "surface", name: "Cap", formula: "sqrt(1 - x^2 - y^2)", size: { x: 5, y: 5, z: 0 } })]), c);
  assert.ok(partial.box.min.x >= -1.05 && partial.box.max.x <= 1.05, `unused corners should not widen box: ${partial.box.min.x}..${partial.box.max.x}`);
  dispose(partial);

  const step = build(scene([solid({ kind: "surface", name: "Step", formula: "floor(x)", size: { x: 2, y: 2, z: 0 } })]), c);
  const stepMesh = step.bodies[0].holder.children[0].children[0] as Mesh;
  assert.ok(stepMesh.geometry.getIndex()!.count < 64 * 64 * 6, "step jump triangles should be skipped");
  dispose(step);

  const tilted = build(scene([
    solid({ kind: "sphere", name: "Keep" }),
    solid({ kind: "hull", name: "Flat", points: [{ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 1 }, { x: 0, y: 1, z: 1 }, { x: 1, y: 1, z: 2 }] }),
  ]), c);
  assert.deepEqual(tilted.broken, ["Flat"]);
  dispose(tilted);
});

test("an orbit fades back with what circles on it", () => {
  const world = build(scene([
    solid({ kind: "sphere", name: "Sun", color: "c1" }),
    solid({ kind: "sphere", name: "Earth", color: "c2", at: { x: 4, y: 0, z: 0 }, around: "Sun", around_seconds: 10 }),
  ]), c);
  fade(world, ["Sun"]);
  const ring = world.root.children.find((o) => o.userData.of !== undefined) as any;
  assert.ok(ring.material.opacity < 0.3);
  dispose(world);
});

test("drawOn preserves 2D canvas when WebGL context is lost", () => {
  const gl = getEngine() as any;
  gl.getContext = () => glCtx;
  const canvas = w.document.createElement("canvas");
  canvas.width = 100;
  canvas.height = 100;
  const before = cleared;
  lost = true;
  drawOn(canvas, new Scene(), new PerspectiveCamera());
  assert.equal(cleared, before);
  lost = false;
});

test("Space handles flat axes without NaN, offset through-axes, and role=application", async () => {
  const flat = build(scene([solid({ kind: "disc", name: "D", radius: 2 })]), c);
  const m1 = await mount(<Space title="Flat" alt="Flat disc" view={null} world={flat} axes="through" />);
  const texts = [...m1.box.querySelectorAll("svg text")];
  assert.ok(texts.length > 0);
  for (const t of texts) {
    assert.notEqual(t.textContent, "NaN");
    assert.ok(Number.isFinite(Number(t.getAttribute("x"))));
    assert.ok(Number.isFinite(Number(t.getAttribute("y"))));
  }
  assert.equal(m1.box.querySelector("svg")!.getAttribute("role"), "application");
  await m1.end();

  const offset = build(scene([solid({ kind: "box", name: "B", at: { x: 11, y: 11, z: 11 }, size: { x: 2, y: 2, z: 2 } })]), c);
  const m2 = await mount(<Space title="Off" alt="Offset box" view={null} world={offset} axes="through" />);
  const zeros = [...m2.box.querySelectorAll("svg text")].filter((t) => t.textContent === "0" && (t as SVGTextElement).style.display !== "none");
  assert.equal(zeros.length, 0);
  await m2.end();
});

test("a scene grows while it is written, a network waits", async () => {
  const m1 = await mount(<Scene3DView spec={scene([solid({ name: "Ball" })])} streaming={true} />);
  assert.ok(m1.box.querySelector("canvas"));
  await m1.end();

  const net = { component: "network", title: "N", directed: false, nodes: [{ name: "A", group: null, size: null, note: null }], links: [] } as never;
  const m2 = await mount(<NetworkView spec={net} streaming={true} />);
  assert.ok(m2.box.querySelector(".skeleton"), "its places are only known once all links are");
  await m2.end();
});

test("network-layout wide nodes, self-loops, close arrowheads, border words, moreLinks", () => {
  const wide = layOut({
    component: "network", title: "W", directed: false,
    nodes: [
      { name: "VeryLongNodeLabelOne", group: null, size: null, note: null },
      { name: "VeryLongNodeLabelTwo", group: null, size: null, note: null },
    ],
    links: [{ source: "VeryLongNodeLabelOne", target: "VeryLongNodeLabelOne", label: "self", weight: 2 }],
  }, 240, measure);
  assert.equal(wide.edges.length, 1);
  assert.ok(Math.abs(wide.dots[0].y - wide.dots[1].y) > 20, "wide nodes should separate vertically on narrow width");

  const loop = lineOf(wide.dots[0], wide.dots[0], 0, 8);
  assert.match(loop.path, /C/);

  const a = { ...wide.dots[0], x: 50, y: 50, r: 9, half: 10, lines: ["A"] };
  const b = { ...wide.dots[1], x: 75, y: 50, r: 9, half: 10, lines: ["B"] };
  const close = lineOf(a, b, 0, 8);
  const [fx, , tx] = close.path.replace(/[MQ]/g, " ").trim().split(/[\s,]+/).map(Number);
  assert.ok(tx > fx, `expected end x (${tx}) > start x (${fx}) on close nodes`);

  const manyLinks = Array.from({ length: 605 }, (_, i) => ({ source: "A", target: "B", label: i === 0 ? "EdgeLabel" : null, weight: null }));
  const over = layOut({ component: "network", title: "M", directed: false, nodes: [{ name: "A", group: null, size: null, note: null }, { name: "B", group: null, size: null, note: null }], links: manyLinks }, 300, measure);
  assert.equal(over.edges.length, 600);
  assert.equal(over.moreLinks, 5);
  const wPos = wordsOf(over.dots, [over.edges[0]], measure, 300);
  if (wPos[0]) assert.ok(wPos[0][0] >= 0 && wPos[0][0] <= 300);
});

test("NetworkView clears over on drag-release outside and renders sr-only links", async () => {
  const net = {
    component: "network", title: "N", directed: true,
    nodes: [{ name: "Alpha", group: null, size: null, note: null }, { name: "Beta", group: null, size: null, note: null }],
    links: [{ source: "Alpha", target: "Beta", label: "calls", weight: 3 }],
  } as never;
  const m = await mount(<NetworkView spec={net} streaming={false} />);
  assert.match(m.box.querySelector("ul.sr-only")!.textContent!, /Alpha to Beta: calls \(3\)/);
  const dot = m.box.querySelector(".network-dot")!;
  await fire(dot, "pointerover");
  assert.match(m.box.querySelector(".stage-note")!.textContent!, /Alpha/);
  await fire(dot, "pointerdown", { button: 0, pointerType: "mouse", clientX: 10, clientY: 10, pointerId: 1 });
  await fire(dot, "pointerout");
  await fire(dot, "pointerup", { button: 0, pointerType: "mouse", clientX: 50, clientY: 50, pointerId: 1 });
  assert.doesNotMatch(m.box.querySelector(".stage-note")!.textContent!, /Alpha/);
  await m.end();
});
