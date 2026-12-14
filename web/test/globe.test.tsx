import { test } from "node:test";
import { seat, shortName } from "../src/components/map-land.ts";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import GlobeView from "../src/components/GlobeView.tsx";
import { arcOver, facing, findCountry, getEarth, segDist, traceRing } from "../src/components/globe.ts";
import { CannotDraw } from "../src/kinds.ts";
import { PickContext } from "../src/pick.ts";
import { shortNumber } from "../src/spec-text.ts";
import { ThemeContext } from "../src/theme.ts";
import type { Globe } from "../src/visual-spec.gen.ts";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

function setupDom() {
  const dom = new JSDOM("<!doctype html><html><body><div id='root'></div></body></html>", { url: "http://localhost/" });
  const w = dom.window as unknown as Record<string, unknown>;
  for (const k of ["window", "document", "HTMLElement", "SVGElement", "Node", "Event", "KeyboardEvent", "PointerEvent", "WheelEvent"]) {
    (globalThis as Record<string, unknown>)[k] = w[k];
  }
  Object.defineProperty(globalThis, "navigator", { value: dom.window.navigator, configurable: true });
  dom.window.matchMedia = () => ({ matches: false, media: "", onchange: null, addListener: () => {}, removeListener: () => {}, addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false });
  (globalThis as Record<string, unknown>).ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
  (globalThis as Record<string, unknown>).IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} };
  (globalThis as Record<string, unknown>).requestAnimationFrame = (cb: (t: number) => void) => setTimeout(() => cb(performance.now()), 0) as unknown as number;
  (globalThis as Record<string, unknown>).cancelAnimationFrame = (id: number) => clearTimeout(id);
  const fills: { style: string }[] = [];
  const noop = () => {};
  const ctxMock = {
    setTransform: noop, clearRect: noop, beginPath: noop, arc: noop, stroke: noop, moveTo: noop, lineTo: noop, closePath: noop, setLineDash: noop,
    measureText: (s: string) => ({ width: s.length * 7 }),
    createRadialGradient: () => ({ addColorStop: noop }),
    fill() { fills.push({ style: String(this.fillStyle) }); },
    lineJoin: "", lineCap: "", fillStyle: "", strokeStyle: "", lineWidth: 0, globalAlpha: 1, font: "",
  };
  (dom.window.HTMLCanvasElement.prototype as unknown as { getContext: () => typeof ctxMock }).getContext = () => ctxMock;
  Object.defineProperty(dom.window.HTMLElement.prototype, "clientWidth", { get: () => 600, configurable: true });
  dom.window.Element.prototype.getBoundingClientRect = () => ({ left: 0, top: 0, right: 600, bottom: 500, width: 600, height: 500, x: 0, y: 0, toJSON: () => ({}) });
  dom.window.Element.prototype.setPointerCapture = noop;
  return { dom, fills, rootEl: dom.window.document.getElementById("root")! };
}

const place = (name: string, lat: number, lon: number, value: number | null = null) => ({ name, lat, lon, value, note: null });

test("Antarctica and Russia rings clip to the horizon without chords across the visible face", () => {
  const { places, countries } = getEarth();
  const n = places.length / 3;
  const [px, py, pz] = [new Float32Array(n), new Float32Array(n), new Float32Array(n)];
  const [cx, cy, R] = [300, 250, 200];
  for (const id of ["ATA", "RUS"]) {
    const country = countries.find((c) => c.id === id)!;
    for (const view of [{ lon: 20, lat: 10 }, { lon: 120, lat: 40 }, { lon: -60, lat: -20 }, { lon: 0, lat: -65 }]) {
      const f = facing(view);
      for (let i = 0; i < n; i++) {
        const [x, y, z] = [places[i * 3], places[i * 3 + 1], places[i * 3 + 2]];
        px[i] = x * f.right[0] + y * f.right[1];
        py[i] = x * f.up[0] + y * f.up[1] + z * f.up[2];
        pz[i] = x * f.out[0] + y * f.out[1] + z * f.out[2];
      }
      for (const ring of country.rings) {
        const ops: { kind: string; x: number; y: number }[] = [];
        const sink = {
          moveTo: (x: number, y: number) => ops.push({ kind: "M", x, y }),
          lineTo: (x: number, y: number) => ops.push({ kind: "L", x, y }),
          arc: (_cx: number, _cy: number, _r: number, _a0: number, a1: number) => ops.push({ kind: "A", x: cx + Math.cos(a1) * R, y: cy + Math.sin(a1) * R }),
          closePath: () => {},
        };
        if (!traceRing(sink, ring, px, py, pz, cx, cy, R)) continue;
        for (let i = 1; i < ops.length; i++) {
          if (ops[i].kind !== "L") continue;
          const [a, b] = [ops[i - 1], ops[i]];
          const da = Math.hypot(a.x - cx, a.y - cy);
          const db = Math.hypot(b.x - cx, b.y - cy);
          assert.ok(da <= R + 1e-4 && db <= R + 1e-4, `${id} point outside disc`);
          if (Math.abs(da - R) < 1 && Math.abs(db - R) < 1 && a.kind !== "A") {
            assert.ok(Math.hypot(b.x - a.x, b.y - a.y) < R * 0.4, `${id} chord across visible face`);
          }
        }
      }
    }
  }
});

test("null vs zero vs dark-mode contrast and single-value/compact legend", async () => {
  const { dom, fills, rootEl } = setupDom();
  const root = createRoot(rootEl);
  const spec: Globe = {
    component: "globe", title: "Data", unit: "₹", view: { lon: 78, lat: 20 },
    places: [], arcs: [],
    countries: [
      { code: "IND", name: "India", value: 1_450_000_000, note: null },
      { code: "FRA", name: "France", value: null, note: null },
      { code: "BRA", name: "Brazil", value: -500_000_000, note: null },
      { code: "AUS", name: "Australia", value: 0, note: null },
    ],
  };
  await act(async () => {
    root.render(createElement(ThemeContext.Provider, { value: "dark" }, createElement(GlobeView, { spec, streaming: false })));
  });
  const keyText = dom.window.document.querySelector(".globe-key")?.textContent ?? "";
  assert.ok(keyText.includes(`₹${shortNumber(1_450_000_000)}`));
  const uniqueFills = new Set(fills.map((f) => f.style));
  assert.ok(uniqueFills.size >= 4, "zero, null/unlisted, positive and negative must be distinct");

  const singleSpec: Globe = {
    component: "globe", title: "Single", unit: null, view: null,
    places: [], arcs: [], countries: [{ code: "IND", name: "India", value: 42, note: null }],
  };
  await act(async () => {
    root.render(createElement(ThemeContext.Provider, { value: "light" }, createElement(GlobeView, { spec: singleSpec, streaming: false })));
  });
  assert.ok(dom.window.document.querySelector(".globe-key"), "single-value legend is shown");
  assert.equal(dom.window.document.querySelector(".globe-key")?.textContent, "42");
  await act(async () => { root.unmount(); });
  dom.window.close();
});

test("interaction, picking, arc labels, and keyboard announcement", async () => {
  const { dom, rootEl } = setupDom();
  const root = createRoot(rootEl);
  const toggled: string[] = [];
  const spec: Globe = {
    component: "globe", title: "Trip", unit: null, view: { lon: 77, lat: 28 },
    places: [place("India", 28.6, 77.2), place("London", 51.5, -0.1)],
    arcs: [{ source: "India", target: "London", label: "9 hours" }],
    countries: [],
  };
  await act(async () => {
    root.render(createElement(PickContext.Provider, { value: { picked: [], marked: [], toggle: (n: string) => toggled.push(n), live: undefined } }, createElement(GlobeView, { spec, streaming: false })));
  });
  const svg = dom.window.document.querySelector("svg.scene3d-over")!;
  const labels = [...dom.window.document.querySelectorAll(".globe-name")].map((n) => n.textContent);
  assert.ok(labels.includes("9 hours"), "arc label is rendered");

  // G9: click on India country polygon away from Delhi dot should not toggle city place "India"
  await act(async () => {
    svg.dispatchEvent(new dom.window.PointerEvent("pointerdown", { button: 0, pointerId: 1, clientX: 295, clientY: 295, bubbles: true }));
    svg.dispatchEvent(new dom.window.PointerEvent("pointerup", { button: 0, pointerId: 1, clientX: 295, clientY: 295, bubbles: true }));
  });
  assert.equal(toggled.length, 0);

  // Gi11 + G6: keyboard turn sets aria-live text and enables Start view; cloning spec keeps moved=true
  await act(async () => {
    svg.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
  });
  const live = dom.window.document.querySelector(".sr-only[aria-live='polite']")?.textContent ?? "";
  assert.match(live, /Facing/);
  const startBtn = [...dom.window.document.querySelectorAll("button")].find((b) => b.getAttribute("aria-label") === "Start view")!;
  assert.equal(startBtn.disabled, false);

  await act(async () => {
    root.render(createElement(PickContext.Provider, { value: { picked: [], marked: [], toggle: (n: string) => toggled.push(n), live: undefined } }, createElement(GlobeView, { spec: { ...spec, title: "Renamed" }, streaming: false })));
  });
  assert.equal(startBtn.disabled, false, "spec clone does not reset moved");

  const empty: Globe = { component: "globe", title: "Empty", unit: null, view: null, places: [], arcs: [], countries: [{ code: "XXX", name: "Atlantis", value: 1, note: null }] };
  await assert.rejects(async () => {
    await act(async () => {
      root.render(createElement(GlobeView, { spec: empty, streaming: false }));
    });
  }, CannotDraw);

  await act(async () => { root.unmount(); });
  dom.window.close();
});

test("arc segment distance, ground vs flight, opposite arcs, and country aliases", () => {
  assert.ok(segDist(0.5, 0.01, 0, 0, 1, 0) < 0.02, "mid-segment hit succeeds");
  const ground = arcOver({ lon: 0, lat: 0 }, { lon: 60, lat: 0 }, "ground");
  assert.ok(ground.every((v) => Math.abs(Math.hypot(...v) - 1) < 1e-6), "ground arc stays on surface");
  const flight = arcOver({ lon: 0, lat: 0 }, { lon: 60, lat: 0 }, "flight");
  assert.ok(Math.hypot(...flight[Math.floor(flight.length / 2)]) > 1.04, "flight arc lifts off");

  const ab = arcOver({ lon: 0, lat: 0 }, { lon: 40, lat: 0 }, null, 0.08);
  const ba = arcOver({ lon: 40, lat: 0 }, { lon: 0, lat: 0 }, null, 0.08);
  const midA = ab[Math.floor(ab.length / 2)];
  const midB = ba[Math.floor(ba.length / 2)];
  assert.ok(Math.hypot(midA[0] - midB[0], midA[1] - midB[1], midA[2] - midB[2]) > 0.1, "opposite arcs separate");

  assert.equal(findCountry({ code: "", name: "United States of America" })?.id, "USA");
  assert.equal(findCountry({ code: "", name: "South Korea" })?.id, "KOR");
  assert.equal(findCountry({ code: "", name: "DR Congo" })?.id, "COD");
  assert.equal(findCountry({ code: "", name: "Türkiye" })?.id, "TUR");
  assert.equal(findCountry({ code: "", name: "UK" })?.id, "GBR");
});

test("labels on a map stay inside it, and off each other and the pins", () => {
  const size = { x: 400, y: 300 };
  const pins = [{ x: 20, y: 150, w: 120, h: 30 }, { x: 385, y: 60, w: 120, h: 30 }, { x: 200, y: 8, w: 100, h: 30 }, { x: 200, y: 60, w: 100, h: 30 }];
  const boxes = seat(size, pins).map((s) => s.box);
  for (const b of boxes) assert.ok(b.x >= 0 && b.y >= 0 && b.x + b.w <= size.x && b.y + b.h <= size.y, JSON.stringify(b));
  for (const [i, a] of boxes.entries()) for (const b of boxes.slice(i + 1)) assert.ok(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y);
  assert.equal(shortName("Daniel K. Inouye International Airport, Honolulu, Hawaii"), "Daniel K. Inouye International Airport");
  assert.equal(shortName("Kolkata, India"), "Kolkata, India");
});
