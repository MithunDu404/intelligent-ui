import { test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { act, type ReactElement } from "react";

const dom = new JSDOM("<!doctype html><body></body>", { url: "http://localhost/", pretendToBeVisual: true });
const w = dom.window as any;
let rubbed: string[] = [];
let made = 0;
Object.assign(globalThis, {
  window: w, document: w.document, HTMLElement: w.HTMLElement, SVGElement: w.SVGElement, Element: w.Element, Node: w.Node, location: w.location, innerHeight: 800, matchMedia: () => ({ matches: true, addEventListener() {}, removeEventListener() {} }),
  addEventListener: w.addEventListener.bind(w), removeEventListener: w.removeEventListener.bind(w), getComputedStyle: w.getComputedStyle.bind(w), IS_REACT_ACT_ENVIRONMENT: true,
  requestAnimationFrame: () => 0, cancelAnimationFrame() {},
  ResizeObserver: class { run: () => void; constructor(run: () => void) { this.run = run; } observe(el: Element) { Object.defineProperty(el, "clientWidth", { configurable: true, value: 700 }); this.run(); } disconnect() {} },
});
w.matchMedia = globalThis.matchMedia;
w.HTMLCanvasElement.prototype.getContext = () => ({ measureText: (t: string) => ({ width: t.length * 7 }) });
w.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
w.HTMLDialogElement.prototype.close = function () { this.open = false; };
w.HTMLMediaElement.prototype.play = async function () { this.dispatchEvent(new w.Event("play")); };
w.HTMLMediaElement.prototype.pause = function () { this.dispatchEvent(new w.Event("pause")); };
URL.createObjectURL = () => `blob:${++made}`;
URL.revokeObjectURL = (url) => { rubbed.push(url); };
const { createRoot } = await import("react-dom/client");
const { default: PhotosView } = await import("../src/components/PhotosView.tsx");
const { default: SoundView } = await import("../src/components/SoundView.tsx");
const { default: VideoView } = await import("../src/components/VideoView.tsx");
const { default: abcjs } = await import("abcjs");
const { beatsOf, cleanAbc, notesOf, oddBars, spoken, writtenIn } = await import("../src/components/score.ts");
const { onPlaying } = await import("../src/playing.ts");
const { canNarrow, change, partsOf } = await import("../src/edit-spec.ts");
const { checkNumbers, doubtful } = await import("../src/check-numbers.ts");
const { copyText, csvText } = await import("../src/spec-text.ts");
const { finishedSoFar, validateSpec } = await import("../src/validate.ts");
const { solidNames } = await import("../src/kinds.ts");

let loud = false;
onPlaying((on) => { loud = on; });
async function mount(el: ReactElement) {
  const box = w.document.body.appendChild(w.document.createElement("div")) as HTMLElement;
  const root = createRoot(box);
  await act(async () => root.render(el));
  return { box, show: (next: ReactElement) => act(async () => root.render(next)), end: () => act(async () => { root.unmount(); box.remove(); }) };
}
const fire = (el: Element, type: string, more: object = {}) => act(async () => { el.dispatchEvent(Object.assign(new w.Event(type, { bubbles: true }), more)); });
const file = (more = {}) => ({ src: "/api/media?u=a", page: "https://commons.wikimedia.org/a", title: "A", author: "Asha", licence: "CC BY 4.0", licence_url: null, width: 800, height: 600, poster: null, youtube: null, seconds: 12, ...more });
const found = (...files: unknown[]) => ({ files, problem: null });

test("a photo that failed doesn't spoil the one that takes its place", async () => {
  const spec = (src: string, n = 2) => ({ component: "photos", title: "P", photos: Array.from({ length: n }, (_, i) => ({ query: `q${i}`, caption: `c${i}` })), found: found(file({ src }), ...(n > 1 ? [file({ src: "/api/media?u=z" })] : [])) }) as never;
  const m = await mount(<PhotosView spec={spec("/api/media?u=a")} streaming={false} />);
  await fire(m.box.querySelector("img")!, "error");
  assert.match(m.box.textContent!, /didn't load/);
  await fire(m.box.querySelector("button.photo")!, "click");
  assert.equal(m.box.querySelector("dialog")!.open, true);
  assert.equal([...m.box.querySelectorAll("button")].some((b) => b.getAttribute("aria-label") === "Next"), false, "there is no other one to go to");
  await m.show(<PhotosView spec={spec("/api/media?u=b", 1)} streaming={false} />);
  assert.doesNotMatch(m.box.textContent!, /didn't load/);
  assert.equal(m.box.querySelector("dialog")!.open, false);
  await m.end();
});

test("a YouTube video gives the microphone back when it stops, and says when it can't be shown", async () => {
  const spec = (youtube: string) => ({ component: "video", title: "V", query: "q", caption: "c", start: null, found: found(file({ src: null, youtube })) }) as never;
  const m = await mount(<VideoView spec={spec("aaaaaaaaaaa")} streaming={false} />);
  await fire(m.box.querySelector(".video-poster")!, "click");
  assert.equal(loud, true);
  const says = (data: object, origin = "https://www.youtube-nocookie.com") => act(async () => { w.dispatchEvent(new w.MessageEvent("message", { data: JSON.stringify(data), origin, source: m.box.querySelector("iframe")!.contentWindow })); });
  await says({ event: "infoDelivery", info: { playerState: 2 } }, "https://evil.example");
  assert.equal(loud, true, "only the player itself is listened to");
  await says({ event: "infoDelivery", info: { playerState: 2 } });
  assert.equal(loud, false);
  await says({ event: "infoDelivery", info: { playerState: 1 } });
  assert.equal(loud, true);
  await says({ event: "onError", info: 150 });
  assert.equal(loud, false);
  assert.match(m.box.textContent!, /doesn't let other pages/);
  await m.show(<VideoView spec={spec("bbbbbbbbbbb")} streaming={false} />);
  assert.equal(m.box.querySelector("iframe"), null, "another video waits for its own press");
  await m.end();
});

test("a video file that can't be opened says so and leaves the microphone on", async () => {
  const m = await mount(<VideoView spec={{ component: "video", title: "V", query: "q", caption: "c", start: null, found: found(file()) } as never} streaming={false} />);
  await fire(m.box.querySelector(".video-poster")!, "click");
  assert.equal(loud, false, "not before it really plays");
  await fire(m.box.querySelector("video")!, "play");
  assert.equal(loud, true);
  await fire(m.box.querySelector("video")!, "error");
  assert.equal(loud, false);
  assert.match(m.box.textContent!, /can't be opened/);
  await m.end();
});

test("a recording of unknown length can be moved through once the file tells", async () => {
  const spec = (src: string, tones: unknown = null) => ({ component: "sound", title: "S", query: "q", tones, caption: "c", found: found(file({ src, seconds: null })) }) as never;
  const m = await mount(<SoundView spec={spec("/api/media?u=a")} streaming={false} />);
  const audio = m.box.querySelector("audio")!;
  Object.defineProperty(audio, "duration", { configurable: true, value: 90 });
  await fire(audio, "durationchange");
  assert.equal(m.box.querySelector("input")!.max, "90");
  await fire(audio, "play");
  await fire(audio, "error");
  assert.equal(loud, false);
  assert.match(m.box.textContent!, /can't be opened/);
  await m.show(<SoundView spec={spec("/api/media?u=b")} streaming={false} />);
  assert.doesNotMatch(m.box.textContent!, /can't be opened/);
  await m.show(<SoundView spec={spec("/api/media?u=b", [{ note: "A4", hz: null, wave: "sine", start: 0, seconds: 1, volume: 0.5 }])} streaming={false} />);
  assert.doesNotMatch(m.box.textContent!, /Asha/, "a recording nobody hears isn't credited");
  await m.end();
  assert.ok(rubbed.length > 0);
});

const tune = (abc: string) => (w.SVGElement.prototype.getBBox = () => ({ x: 0, y: 0, width: 10, height: 10 }), abcjs.renderAbc(w.document.createElement("div"), cleanAbc(abc), { add_classes: true })[0]);
const head = (meter: string, more = "") => `X:1\nM:${meter}\nL:1/8\n${more}K:C\n`;
const starts = (abc: string, tempo: number) => notesOf(tune(abc), tempo).notes.map((n) => Number(n.start.toFixed(3)));

test("the tempo counts the beats of the meter, also when it changes on the way", () => {
  const jig = tune(`${head("6/8", "Q:3/8=60\n")}CDE FGA|`);
  assert.equal(jig.getBpm(), 60);
  assert.ok(Math.abs(notesOf(jig, 60).notes[3].start - 1) < 1e-6, "in 6/8, three eighths are one beat");
  assert.equal(beatsOf(90, jig), 60);
  assert.ok(Math.abs(starts(`${head("2/2", "Q:1/2=60\n")}C4D4|`, 60)[1] - 1) < 1e-6);
  const faster = starts(`${head("4/4")}C2D2E2F2|[Q:1/4=120]C2D2E2F2|`, 60);
  assert.deepEqual(faster.slice(3), [3, 4, 4.5, 5, 5.5]);
});

test("a long piece for two hands is cut for both at the same place", () => {
  const { notes, cut } = notesOf(tune(`X:1\nM:4/4\nL:1/1\nV:1\nV:2 clef=bass\nK:C\nV:1\n${"c|".repeat(200)}\nV:2\n${"C,|".repeat(200)}`), 60);
  assert.equal(cut, true);
  const [high, low] = [notes.filter((n) => n.hz > 300), notes.filter((n) => n.hz < 300)];
  assert.ok(Math.abs(high.length - low.length) <= 1, `${high.length} and ${low.length}`);
  assert.match(spoken(notes), /^C5 with C3, /);
});

test("tied and ornamented notes have their place in time, and a repeat has two", () => {
  const abc = `${head("4/4")}C4-C4|!trill!D4 {e}E4|\n|:F8:|`;
  const t = tune(abc);
  const at = writtenIn(new abcjs.TimingCallbacks(t, { qpm: 60 }).noteTimings as never);
  assert.deepEqual(at.map((n) => n.start), [0, 2, 4, 6, 8, 12]);
  assert.equal(at.at(-1)!.from, at.at(-2)!.from);
});

test("only the tune is read: no prose, one number, one tune", () => {
  assert.equal(cleanAbc("M:4/4\nX:7\nK:C\n%%begintext\nCABBAGE is here\n%%endtext\nCDEF|\nX:8\nK:G\nGABc|"), "X:1\nM:4/4\nK:C\nCDEF|");
  assert.equal(cleanAbc("X:1\nQ:1/4=90\nK:C\nC|\nQ:1/4=60\nD|", true), "X:1\nK:C\nC|\nQ:1/4=60\nD|");
  const times = (...ms: number[]) => ms.map((milliseconds, measureNumber) => ({ milliseconds, measureNumber, millisecondsPerMeasure: 1000 }));
  assert.deepEqual(oddBars(times(0, 1250, 2250), "M:4/4\nK:C"), [1], "a first bar can be short, but not long");
  assert.deepEqual(oddBars(times(0, 1000, 1500, 2000), "M:4/4\nK:C\nC|[Q:1/4=120]D|"), []);
});

const globe = (more = {}) => ({ component: "globe", title: "G", unit: "m", view: { lat: 1, lon: 2 }, places: [{ name: "Delhi", lat: 28, lon: 77, value: 32, note: "a\tb" }, { name: "Paris", lat: 48, lon: 2, value: 2, note: null }], arcs: [{ source: "delhi", target: "PARIS", label: null, look: "flight" }], countries: [], ...more }) as never;
test("a globe is narrowed, checked and copied whole", () => {
  assert.equal(canNarrow(globe(), ["Delhi", "Paris"]), false);
  const only = change(globe(), "only", ["delhi → PARIS"]).spec as any;
  assert.deepEqual([only.places.length, only.arcs.length, only.view], [2, 1, null]);
  const checked = checkNumbers(globe(), new Set([32]))!;
  assert.deepEqual([checked.total, doubtful(globe(), checked.missing)], [2, ["Paris"]]);
  assert.ok(csvText(globe({ countries: [{ code: "IND", name: "India", value: 1, note: null }] })).split("\r\n").every((r) => r.split(",").length === 6));
  assert.match(copyText(globe({ countries: [{ code: "IND", name: "India", value: 1, note: null }] })), /India\tIND/);
});

test("a visual still being written keeps what is whole, whatever came first", () => {
  const late = finishedSoFar({ component: "globe", title: "G", countries: [{ code: "IND", name: "India", value: 1, note: null }], places: [{ name: "Del" }] }) as any;
  assert.deepEqual([late.countries.length, late.places.length], [1, 0]);
  assert.equal(validateSpec(finishedSoFar({ component: "globe", title: "G", countries: [{ code: "IND", name: "India", value: 1, note: null }, { code: "F" }] })).ok, true);
});

const solid = (name: string | null) => ({ name, note: null, kind: "sphere", at: { x: 0, y: 0, z: 0 }, to: null, size: null, radius: 1, turn: null, points: null, formula: null, color: "mark", opacity: null, around: null, around_seconds: null, spin_seconds: null });
test("names stay with their parts, and copying says who made what", () => {
  const scene = { component: "scene3d", title: "T", alt: "", axes: false, view: null, solids: ["", "Sun", null, "Earth"].map(solid) } as never;
  assert.deepEqual(solidNames(scene), [null, "Sun", null, "Earth"]);
  assert.deepEqual(change(scene, "highlight", ["sun"]).marked, ["Sun"]);
  assert.match(copyText({ component: "video", title: "V", query: "q", caption: "c", start: null, found: found(file()) } as never), /Asha, CC BY 4\.0/);
  const links = { component: "network", title: "N", directed: false, nodes: ["A", "B", "Alone"].map((name) => ({ name, group: null, size: null, note: null })), links: [{ source: "A", target: "B", label: "x\ty", weight: null }] } as never;
  assert.deepEqual(copyText(links).split("\n"), ["From\tTo\tLink", "A\tB\tx y", "Alone\t\t"]);
  assert.equal(partsOf({ component: "sound", title: "S", query: null, caption: null, tones: Array.from({ length: 80 }, () => ({ note: "A4", hz: null, wave: "sine", start: 0, seconds: 1, volume: 1 })) } as never).length, 64);
});
