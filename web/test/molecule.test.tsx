import { test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { act, type ReactElement } from "react";
import { DoubleSide, InstancedMesh, Mesh, MeshStandardMaterial } from "three";

const dom = new JSDOM("<!doctype html><body></body>", { url: "http://localhost/", pretendToBeVisual: true });
const w = dom.window as any;
Object.assign(globalThis, {
  window: w, document: w.document, HTMLElement: w.HTMLElement, SVGElement: w.SVGElement, Element: w.Element, Node: w.Node, location: w.location,
  innerHeight: 800, devicePixelRatio: 1, matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
  addEventListener: w.addEventListener.bind(w), removeEventListener: w.removeEventListener.bind(w), getComputedStyle: w.getComputedStyle.bind(w), IS_REACT_ACT_ENVIRONMENT: true,
  requestAnimationFrame: () => 0, cancelAnimationFrame() {},
  IntersectionObserver: class { observe() {} disconnect() {} },
  ResizeObserver: class { run: () => void; constructor(run: () => void) { this.run = run; } observe(el: Element) { Object.defineProperty(el, "clientWidth", { configurable: true, value: 500 }); this.run(); } disconnect() {} },
});
w.matchMedia = globalThis.matchMedia;
w.Element.prototype.setPointerCapture = () => {};
const glCtx = new Proxy({
  isContextLost: () => false, MAX_VIEWPORT_DIMS: 0x0d3a, VERSION: 0x1f02, SHADING_LANGUAGE_VERSION: 0x8b8c, ACTIVE_UNIFORMS: 0x8b86, ACTIVE_ATTRIBUTES: 0x8b89,
  getParameter: (p: any) => (p === 0x1f02 ? "WebGL 2.0" : p === 0x8b8c ? "WebGL GLSL ES 3.00" : p === 0x0d3a ? [4096, 4096] : p === 0x846d || p === 0x846e ? [1, 1] : 16),
  getExtension: () => null, getSupportedExtensions: () => [], getContextAttributes: () => ({ alpha: true, antialias: true }),
  getShaderPrecisionFormat: () => ({ precision: 23, rangeMin: 127, rangeMax: 127 }), getShaderParameter: () => true, getProgramParameter: (_: any, p: number) => (p === 0x8b86 || p === 0x8b89 ? 0 : true),
  getError: () => 0, checkFramebufferStatus: () => 0x8cd5, createBuffer: () => ({}), createTexture: () => ({}), createFramebuffer: () => ({}), createRenderbuffer: () => ({}), createProgram: () => ({}), createShader: () => ({}), createVertexArray: () => ({}),
} as Record<string, any>, { get: (target, prop: string) => (prop in target ? target[prop] : /^[A-Z0-9_]+$/.test(prop) ? 0 : () => {}) });
w.HTMLCanvasElement.prototype.getContext = function (kind: string) {
  if (kind === "2d") return { measureText: (t: string) => ({ width: t.length * 8 }), clearRect: () => {}, drawImage: () => {} };
  return glCtx;
};

const { createRoot } = await import("react-dom/client");
const { CHART_COLORS } = await import("../src/theme.ts");
const { PickContext } = await import("../src/pick.ts");
const { elementColor, flatOf } = await import("../src/components/molecule.ts");
const { moleculeWorld, structureWorld } = await import("../src/components/ribbon.ts");
const { default: MoleculeView } = await import("../src/components/MoleculeView.tsx");

const light = CHART_COLORS.light;
const dark = CHART_COLORS.dark;

const atoms = (symbols: string[], xy: [number, number][], bonds: [number, number, number, number][], charges?: number[]) => ({
  symbols, x: xy.map(([x]) => x), y: xy.map(([, y]) => y), z: xy.map(() => 0), charges: charges ?? symbols.map(() => 0), bonds,
});

async function mount(el: ReactElement) {
  const box = w.document.body.appendChild(w.document.createElement("div")) as HTMLElement;
  const root = createRoot(box);
  await act(async () => root.render(el));
  return { box, show: (next: ReactElement) => act(async () => root.render(next)), end: () => act(async () => { root.unmount(); box.remove(); }) };
}
const click = (el: Element) => act(async () => { el.dispatchEvent(new w.MouseEvent("click", { bubbles: true })); });

test("ribbon handles missing O at 90-degree turns, coinciding points, terminal strand arrowheads, and DoubleSide", () => {
  const s = {
    id: "1TST", title: "Test", others: [],
    chains: [{
      id: "A", about: "Test chain", kind: "protein" as const,
      points: [[0, 0, 0], [3.8, 0, 0], [3.8, 0, 0], [3.8, 3.8, 0], [3.8, 7.6, 0]],
      sides: [[0, 1, 0], [3.8, 0, 0], [3.8, 0, 0], [3.8, 3.8, 0], [3.8, 7.6, 1]],
      folds: "--SSS", names: ["ALA", "GLY", "GLY", "VAL", "LEU"],
    }],
  };
  const world = structureWorld(s, [{ key: "A", name: "Chain A", note: "test" }], light);
  const mesh = world.bodies[0].holder.children[0] as Mesh;
  assert.equal((mesh.material as MeshStandardMaterial).side, DoubleSide);
  const pos = mesh.geometry.getAttribute("position");
  const norm = mesh.geometry.getAttribute("normal");
  for (let i = 0; i < pos.count; i++) {
    assert.ok(Number.isFinite(pos.getX(i)) && Number.isFinite(pos.getY(i)) && Number.isFinite(pos.getZ(i)));
    assert.ok(Number.isFinite(norm.getX(i)) && Number.isFinite(norm.getY(i)) && Number.isFinite(norm.getZ(i)));
  }
  let maxDist = 0;
  for (let i = pos.count - 12; i < pos.count; i++) maxDist = Math.max(maxDist, Math.hypot(pos.getX(i) - 3.8, pos.getZ(i)));
  assert.ok(maxDist < 0.35, `terminal strand should taper to a tip, got radius ${maxDist}`);
});

test("nucleic acid paired bases meet at midpoint and ligand bonds use covalent radii without H-H", () => {
  const dna = {
    id: "1DNA", title: "DNA",
    chains: [
      { id: "A", about: "Strand A", kind: "nucleic" as const, points: [[0, 0, 0], [0, 3.4, 0]], sides: [[5, 0, 0], [5, 3.4, 0]], folds: "--", names: ["DA", "DG"] },
      { id: "B", about: "Strand B", kind: "nucleic" as const, points: [[12.8, 0, 0], [12.8, 3.4, 0]], sides: [[7.8, 0, 0], [7.8, 3.4, 0]], folds: "--", names: ["DT", "DC"] },
    ],
    others: [{ name: "LIG", chain: "A", symbols: ["C", "H", "H", "I", "S", "S"], points: [[0, 0, 0], [-0.6, 0.9, 0], [-0.6, -0.9, 0], [2.14, 0, 0], [5, 0, 0], [7.05, 0, 0]] }],
  };
  const world = structureWorld(dna, [
    { key: "A", name: "Chain A", note: "A" },
    { key: "B", name: "Chain B", note: "B" },
    { key: "LIG", name: "LIG", note: "ligand" },
  ], dark);
  const rungMesh = world.bodies[0].holder.children[1] as InstancedMesh;
  const mat = new (rungMesh.instanceMatrix.array.constructor as any)(16);
  rungMesh.getMatrixAt(0, { fromArray: (a: any, o: number) => mat.set(a.subarray(o, o + 16)) } as any);
  assert.ok(Math.abs(mat[12] - 3.2) < 0.05, `rung should span from 0 to midpoint 6.4 (center 3.2), got ${mat[12]}`);

  const ligSticks = world.bodies[2].holder.children.at(-1) as InstancedMesh;
  assert.equal(ligSticks.count, 4, "should bond C-H, C-H, C-I, S-S and skip H-H");
  assert.notEqual(elementColor("C", dark), "#56666e");
  assert.notEqual(elementColor("H", light), "#d3dce0");
});

test("3D aromatic bonds use two sticks per end, not three", () => {
  const ring = atoms(["C", "C"], [[0, 0], [1.4, 0]], [[0, 1, 4, 0]]);
  const world = moleculeWorld(ring, [{ key: "C", name: "Carbon", note: "2" }], light);
  const sticks = world.bodies[0].holder.children[1] as InstancedMesh;
  assert.equal(sticks.count, 4);
});

test("2D layout handles narrow rooms, tall molecules, H nudging, label trimming, HO side, aromatic/wavy, and terminal C=C", () => {
  const narrow = flatOf(atoms(["C", "O"], [[0, 0], [1.5, 0]], [[0, 1, 1, 0]]), light, 40);
  assert.ok(narrow.width > 0 && narrow.height > 0);
  assert.ok(narrow.spots[0].x < narrow.spots[1].x);

  const tall = flatOf(atoms(["C", "C"], [[0, 0], [0, 20]], [[0, 1, 1, 0]]), light, 400);
  assert.ok(tall.height < 520);

  const crowded = flatOf(atoms(["H", "C", "O"], [[0.8, 0], [0, 0], [0.85, 0.1]], [[1, 0, 1, 0], [1, 2, 1, 0]]), light, 400, true);
  assert.ok(Math.hypot(crowded.spots[0].x - crowded.spots[2].x, crowded.spots[0].y - crowded.spots[2].y) > 10);
  assert.ok(crowded.spots[0].x > 0 && crowded.spots[0].y > 0);

  const nh2 = flatOf(atoms(["C", "N", "C", "H"], [[-1.5, 0], [0, 0], [1.5, 0], [0, 1]], [[0, 1, 1, 0], [1, 2, 1, 0], [1, 3, 1, 0]]), light, 400);
  const rightBond = nh2.bonds.find((b) => b.x2 > b.x1 && Math.abs(b.x1 - nh2.labels[0].x) < 40)!;
  const bondStart = rightBond.x1 - nh2.labels[0].x;
  assert.ok(bondStart > 16, `bond leaving rightward from NH should clear H, got ${bondStart}`);

  const fork = flatOf(atoms(["C", "N", "C"], [[-1, 0], [0, 0], [2, 0]], [[0, 1, 1, 0], [1, 2, 1, 0]]), light, 400);
  assert.equal(fork.labels.find((l) => l.symbol === "N")!.before, "");

  const aroWavy = flatOf(atoms(["C", "C", "O"], [[0, 0], [1.5, 0], [3, 0]], [[0, 1, 4, 0], [1, 2, 1, 4]]), light, 400);
  assert.ok(aroWavy.bonds.some((b) => b.look === "dash"));
  assert.ok(aroWavy.bonds.some((b) => b.look === "wavy"));

  const ethene = atoms(["C", "C", "H", "H"], [[0, 0], [1.3, 0], [2, 0.7], [2, -0.7]], [[0, 1, 2, 0], [1, 2, 1, 0], [1, 3, 1, 0]]);
  const skel = flatOf(ethene, light, 400, false);
  const full = flatOf(ethene, light, 400, true);
  assert.ok(Math.abs((skel.bonds[0].y1 + skel.bonds[1].y1) / 2 - skel.spots[0].y) < 1);
  assert.ok(Math.abs((full.bonds[0].y1 + full.bonds[1].y1) / 2 - full.spots[0].y) < 1);
});

test("another molecule starts afresh, a broken answer is said, and the hydrogen in OH can be picked", async () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response("<html>502 Bad Gateway</html>", { status: 502, headers: { "content-type": "text/html" } });
  const specA = {
    component: "molecule", title: "Water", name: "water", caption: null, look: "flat",
    found: { name: "Water", systematic: null, formula: "H2O", weight: 18, page: null, flat: atoms(["O", "H", "H"], [[0, 0], [0.8, 0.5], [-0.8, 0.5]], [[0, 1, 1, 0], [0, 2, 1, 0]]), solid: null, structure: null, parts: [], problem: null },
  } as any;
  const specB = {
    component: "molecule", title: "Ethanol", name: "ethanol", caption: null, look: "flat",
    found: {
      name: "Ethanol", systematic: null, formula: "C2H6O", weight: 46, page: null,
      flat: atoms(["C", "C", "O", "H"], [[0, 0], [1.5, 0], [2.5, 0], [3.2, 0.4]], [[0, 1, 1, 0], [1, 2, 1, 0], [2, 3, 1, 0]]),
      solid: atoms(["C", "C", "O"], [[0, 0], [1.5, 0], [2.5, 0]], [[0, 1, 1, 0], [1, 2, 1, 0]]),
      structure: null, parts: [{ key: "O", name: "Oxygen", note: "1" }, { key: "H", name: "Hydrogen", note: "6" }], problem: null,
    },
  } as any;

  const m = await mount(
    <PickContext.Provider value={{ picked: ["Hydrogen"], marked: [], toggle: () => {} }}>
      <MoleculeView spec={specB} streaming={false} />
    </PickContext.Provider>
  );
  assert.ok(!m.box.querySelector("svg")!.getAttribute("aria-label")!.endsWith(". ."));
  const hSpan = [...m.box.querySelectorAll("svg tspan")].find((t) => t.textContent === "H");
  const oSpan = [...m.box.querySelectorAll("svg tspan")].find((t) => t.textContent === "O");
  assert.equal(hSpan?.getAttribute("opacity"), null);
  assert.equal(oSpan?.getAttribute("opacity"), "0.35");

  const specC = {
    component: "molecule", title: "Hemoglobin", name: "4HHB", caption: null, look: "3d",
    found: { name: "Hemoglobin", systematic: null, formula: null, weight: null, page: null, flat: null, solid: null, structure: "4HHB", parts: [{ key: "A", name: "Chain A", note: "alpha" }], problem: null },
  } as any;
  await m.show(<MoleculeView spec={specC} streaming={false} />);
  await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
  assert.match(m.box.querySelector(".problem")!.textContent!, /502/);

  await m.show(<MoleculeView spec={specA} streaming={false} />);
  assert.ok(!m.box.querySelector("svg")!.getAttribute("aria-label")!.endsWith(". ."));
  assert.equal(m.box.querySelector(".problem"), null);

  await m.end();
  globalThis.fetch = realFetch;
});
