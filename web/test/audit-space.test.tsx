import { test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { act, type ReactElement } from "react";

const dom = new JSDOM("<!doctype html><body></body>", { url: "http://localhost/", pretendToBeVisual: true });
const w = dom.window as any;
const captured: number[] = [];
Object.assign(globalThis, {
  window: w, document: w.document, HTMLElement: w.HTMLElement, SVGElement: w.SVGElement, Element: w.Element, Node: w.Node,
  Event: w.Event, KeyboardEvent: w.KeyboardEvent, PointerEvent: w.PointerEvent, MouseEvent: w.MouseEvent, DOMException: w.DOMException,
  location: w.location, innerHeight: 800, devicePixelRatio: 1,
  matchMedia: () => ({ matches: true, addEventListener() {}, removeEventListener() {} }),
  addEventListener: w.addEventListener.bind(w), removeEventListener: w.removeEventListener.bind(w), getComputedStyle: w.getComputedStyle.bind(w),
  IS_REACT_ACT_ENVIRONMENT: true, requestAnimationFrame: () => 0, cancelAnimationFrame() {},
  IntersectionObserver: class { observe() {} disconnect() {} },
  ResizeObserver: class { run: () => void; constructor(run: () => void) { this.run = run; } observe(el: Element) { Object.defineProperty(el, "clientWidth", { configurable: true, value: 600 }); this.run(); } disconnect() {} },
});
w.matchMedia = globalThis.matchMedia;
w.Element.prototype.getBoundingClientRect = () => ({ left: 0, top: 0, right: 600, bottom: 450, width: 600, height: 450, x: 0, y: 0, toJSON: () => ({}) });
w.Element.prototype.setPointerCapture = (id: number) => { captured.push(id); };
const glCtx = new Proxy({
  isContextLost: () => false, MAX_VIEWPORT_DIMS: 0x0d3a, VERSION: 0x1f02, SHADING_LANGUAGE_VERSION: 0x8b8c, ACTIVE_UNIFORMS: 0x8b86, ACTIVE_ATTRIBUTES: 0x8b89,
  getParameter: (p: any) => (p === 0x1f02 ? "WebGL 2.0" : p === 0x8b8c ? "WebGL GLSL ES 3.00" : p === 0x0d3a ? [4096, 4096] : p === 0x846d || p === 0x846e ? [1, 1] : 16),
  getExtension: () => null, getSupportedExtensions: () => [], getContextAttributes: () => ({ alpha: true, antialias: true }),
  getShaderPrecisionFormat: () => ({ precision: 23, rangeMin: 127, rangeMax: 127 }), getShaderParameter: () => true, getProgramParameter: (_: any, p: number) => (p === 0x8b86 || p === 0x8b89 ? 0 : true),
  getError: () => 0, checkFramebufferStatus: () => 0x8cd5, createBuffer: () => ({}), createTexture: () => ({}), createFramebuffer: () => ({}), createRenderbuffer: () => ({}), createProgram: () => ({}), createShader: () => ({}), createVertexArray: () => ({}),
} as Record<string, any>, { get: (target, prop: string) => (prop in target ? target[prop] : /^[A-Z0-9_]+$/.test(prop) ? 0 : () => {}) });
const ctx2d = {
  setTransform() {}, clearRect() {}, beginPath() {}, arc() {}, stroke() {}, moveTo() {}, lineTo() {}, closePath() {}, setLineDash() {}, fill() {}, drawImage() {},
  createRadialGradient: () => ({ addColorStop() {} }), measureText: (t: string) => ({ width: t.length * 7 }),
  lineJoin: "", lineCap: "", fillStyle: "", strokeStyle: "", lineWidth: 0, globalAlpha: 1, font: "",
};
w.HTMLCanvasElement.prototype.getContext = (kind: string) => (kind === "2d" ? ctx2d : glCtx);
w.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
w.HTMLDialogElement.prototype.close = function () { this.open = false; };

const { createRoot } = await import("react-dom/client");
const { CHART_COLORS } = await import("../src/theme.ts");
const { flatOf } = await import("../src/components/molecule.ts");
const { build, dispose } = await import("../src/components/solids.ts");
const { Space } = await import("../src/components/Space.tsx");
const { default: GlobeView, clipEdge } = await import("../src/components/GlobeView.tsx");
const { flight, together } = await import("../src/components/map-text.ts");
const { default: PhotosView } = await import("../src/components/PhotosView.tsx");
const { usePlayer } = await import("../src/components/use-player.tsx");
const { default: VideoView } = await import("../src/components/VideoView.tsx");

const light = CHART_COLORS.light;

async function mount(el: ReactElement) {
  const box = w.document.body.appendChild(w.document.createElement("div")) as HTMLElement;
  const root = createRoot(box);
  await act(async () => root.render(el));
  return { box, end: () => act(async () => { root.unmount(); box.remove(); }) };
}
const fire = (el: Element, type: string, more: object = {}) => act(async () => { el.dispatchEvent(Object.assign(new w.Event(type, { bubbles: true }), more)); });

test("1. flatOf returns an empty drawing for an empty atoms list", () => {
  const empty = flatOf({ symbols: [], x: [], y: [], z: [], charges: [], bonds: [] }, light, 400);
  assert.deepEqual(empty, { width: 0, height: 0, labels: [], bonds: [], spots: [], hidden: 0 });
});

test("2. flatOf shrinks layout so outer atom labels fit within room", () => {
  const atoms = {
    symbols: ["N", "C", "C", "C", "C", "N"],
    x: [0, 1.5, 3, 4.5, 6, 7.5],
    y: [0, 0.5, 0, 0.5, 0, 0.5],
    z: [0, 0, 0, 0, 0, 0],
    charges: [1, 0, 0, 0, 0, 0],
    bonds: [[0, 1, 1, 0], [1, 2, 1, 0], [2, 3, 1, 0], [3, 4, 1, 0], [4, 5, 1, 0]] as [number, number, number, number][],
  };
  const room = 140;
  const drawn = flatOf(atoms, light, room);
  assert.ok(drawn.width <= room, `expected width <= ${room}, got ${drawn.width}`);
});

test("3. Space and GlobeView drop uncaptured pointers on pointerleave so next drag is not a pinch", async () => {
  const world = build({
    component: "scene3d", title: "T", alt: "A", axes: false, view: null,
    solids: [{ kind: "sphere", name: "S", note: null, color: "c1", opacity: 1, at: { x: 0, y: 0, z: 0 }, to: null, size: null, radius: 1, points: null, formula: null, turn: null, around: null, around_seconds: null, spin_seconds: null }],
  } as never, light);
  const m1 = await mount(<Space title="T" alt="A" view={null} world={world} />);
  const svg1 = m1.box.querySelector("svg.scene3d-over")!;
  captured.length = 0;
  await fire(svg1, "pointerdown", { button: 0, pointerId: 1, clientX: 100, clientY: 100 });
  await fire(svg1, "pointerout", { pointerId: 1 });
  await fire(svg1, "pointerdown", { button: 0, pointerId: 2, clientX: 100, clientY: 100 });
  await fire(svg1, "pointermove", { pointerId: 2, buttons: 1, clientX: 120, clientY: 100 });
  assert.deepEqual(captured, [2], "Space should treat second pointer as a single-finger drag");
  await fire(svg1, "pointerup", { pointerId: 2, clientX: 120, clientY: 100 });
  await fire(svg1, "pointerdown", { button: 0, pointerId: 3, clientX: 100, clientY: 100 });
  await fire(svg1, "pointercancel", { pointerId: 3 });
  await fire(svg1, "pointermove", { pointerId: 3, buttons: 1, clientX: 140, clientY: 100 });
  assert.deepEqual(captured, [2], "Space should clear drag on pointercancel");
  await m1.end();
  dispose(world);

  const globeSpec = { component: "globe", title: "G", unit: null, view: null, places: [{ name: "Delhi", lat: 28.6, lon: 77.2, value: null, note: null }], arcs: [], countries: [] } as never;
  const m2 = await mount(<GlobeView spec={globeSpec} streaming={false} />);
  const svg2 = m2.box.querySelector("svg.scene3d-over")!;
  captured.length = 0;
  await fire(svg2, "pointerdown", { button: 0, pointerId: 10, clientX: 100, clientY: 100 });
  await fire(svg2, "pointerout", { pointerId: 10 });
  await fire(svg2, "pointerdown", { button: 0, pointerId: 11, clientX: 100, clientY: 100 });
  await fire(svg2, "pointermove", { pointerId: 11, buttons: 1, clientX: 120, clientY: 100 });
  assert.deepEqual(captured, [11], "GlobeView should treat second pointer as a single-finger drag");
  await fire(svg2, "pointerup", { pointerId: 11, clientX: 120, clientY: 100 });
  await fire(svg2, "pointerdown", { button: 0, pointerId: 12, clientX: 100, clientY: 100 });
  await fire(svg2, "pointercancel", { pointerId: 12 });
  await fire(svg2, "pointermove", { pointerId: 12, buttons: 1, clientX: 140, clientY: 100 });
  assert.deepEqual(captured, [11], "GlobeView should clear drag on pointercancel");
  await m2.end();
});

test("4. clipEdge clips elevated arcs with both ends at z < 0 onto the silhouette circle", () => {
  const sameZ = clipEdge([0.6, 0.85, -0.1], [0.55, 0.8, -0.1]);
  assert.ok(Number.isFinite(sameZ[0]) && Number.isFinite(sameZ[1]));
  assert.ok(Math.abs(Math.hypot(...sameZ) - 1) < 1e-6);

  const reversedZ = clipEdge([0.6, 0.85, -0.1], [0.55, 0.8, -0.09]);
  assert.ok(reversedZ[0] >= 0.55 && reversedZ[0] <= 0.61);
  assert.ok(reversedZ[1] >= 0.8 && reversedZ[1] <= 0.86);
  assert.ok(Math.abs(Math.hypot(...reversedZ) - 1) < 1e-6);
});

test("5. flight produces a proper great circle for antipodal points", () => {
  const path = flight([0, 0], [0, 180]);
  assert.ok(path.length > 2);
  assert.ok(Math.max(...path.map(([lat]) => Math.abs(lat))) > 45);
  assert.ok(path.every(([lat, lon]) => Number.isFinite(lat) && Number.isFinite(lon)));
});

test("6. together keeps a 180-crossing flight and its destination pin on the same copy", () => {
  const seat = together([-100, 0, 100], true);
  const arc = flight([0, 100], [0, -100]).map(([lat, lon], i) => [lat, i ? lon : seat(lon)]);
  const endLon = arc.at(-1)![1] as number;
  assert.ok(Math.abs(endLon - seat(-100)) < 1e-6, `flight ended at ${endLon} while pin is at ${seat(-100)}`);
});

test("7. PhotosView renders didn't load instead of an empty img when src is missing or refused", async () => {
  const file = (src: unknown) => ({ src, page: "https://commons.wikimedia.org/a", title: "A", author: "Asha", licence: "CC BY 4.0", licence_url: null, width: 800, height: 600, poster: null, youtube: null, seconds: null });
  const spec = {
    component: "photos", title: "P",
    photos: [{ query: "q1", caption: "c1" }, { query: "q2", caption: "c2" }],
    found: { files: [file(null), file("https://evil.example/pic.jpg")], problem: null },
  } as never;
  const m = await mount(<PhotosView spec={spec} streaming={false} />);
  assert.equal(m.box.querySelectorAll("img").length, 0);
  assert.equal(m.box.textContent!.match(/didn't load/g)?.length, 2);
  await m.end();
});

test("8. usePlayer ignores AbortError on play() and reports other errors", async () => {
  let err: unknown = null;
  w.HTMLMediaElement.prototype.play = () => Promise.reject(err);
  function Probe() {
    const p = usePlayer("/api/media?u=a", 10);
    return <>{p.bar()}{p.problem && <p className="problem">{p.problem}</p>}</>;
  }
  const m = await mount(<Probe />);
  err = new w.DOMException("interrupted", "AbortError");
  await fire(m.box.querySelector("button")!, "click");
  assert.equal(m.box.querySelector(".problem"), null);

  err = new Error("NotAllowedError");
  await fire(m.box.querySelector("button")!, "click");
  assert.equal(m.box.querySelector(".problem")!.textContent, "NotAllowedError");
  await m.end();
});

test("9. VideoView ignores non-JSON and non-object YouTube messages without throwing", async () => {
  const spec = {
    component: "video", title: "V", query: "q", caption: "c", start: null,
    found: { files: [{ src: null, youtube: "aaaaaaaaaaa", poster: null, page: "https://youtube.com", title: "V", author: null, licence: null, licence_url: null, width: null, height: null, seconds: 10 }], problem: null },
  } as never;
  const m = await mount(<VideoView spec={spec} streaming={false} />);
  await fire(m.box.querySelector(".video-poster")!, "click");
  const source = m.box.querySelector("iframe")!.contentWindow;
  const send = (data: unknown) => act(async () => { w.dispatchEvent(new w.MessageEvent("message", { data, origin: "https://www.youtube-nocookie.com", source })); });
  await send("not json");
  await send("null");
  await send(123);
  assert.equal(m.box.querySelector(".problem"), null);
  await m.end();
});
