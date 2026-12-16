import { test } from "node:test";
import assert from "node:assert/strict";
import { screenContext } from "../src/agent.ts";
import { angleAt, areaOf, far, measureOf, solve } from "../src/components/geometry.ts";
import { besides, inTheme, spread } from "../src/components/picture.ts";
import { areaUnder, drawable, marksAlong, niceStep, reachOf, slopeAt, tracePieces, zoomAt, type XY } from "../src/components/plane-math.ts";
import { firstFrame, marksAt, readPlot, troubles } from "../src/components/plot-read.ts";
import { posesAt, stepAt, strangers, timesOf } from "../src/components/scene.ts";
import { ROW, layOut } from "../src/components/timeline-layout.ts";
import { change, fromGrid, partsOf, toGrid } from "../src/edit-spec.ts";
import { chartAsTable, copyText } from "../src/spec-text.ts";
import { CHART_COLORS } from "../src/theme.ts";
import { finishedSoFar, validateSpec } from "../src/validate.ts";
import type { Geometry, Move, Plot, Scene, Timeline } from "../src/visual-spec.gen.ts";
import { readWhen, ticksFor, whenText, yearText } from "../src/when.ts";

const wide = (text: string) => text.length * 8;
const close = (a: number, b: number, by = 1e-6) => assert.ok(Math.abs(a - b) < by, `${a} is not ${b}`);
const ev = (label: string, start: string, end: string | null = null, lane: string | null = null) => ({ label, start, end, lane, note: null });
const line = (...events: Timeline["events"]): Timeline => ({ component: "timeline", title: "T", events });

test("dates are read however they are written, and nothing else is", () => {
  const said = (s: string) => { const w = readWhen(s); return w && whenText(w); };
  assert.equal(said("1947"), "1947");
  assert.equal(said("1969-07-20 20:17"), "20 Jul 1969, 20:17");
  assert.equal(said("20 July 1969"), "20 Jul 1969");
  assert.equal(said("-44"), "44 BCE");
  assert.equal(said("44 BCE"), "44 BCE");
  assert.equal(said("c. 1200"), "1200");
  assert.equal(said("-66000000"), "66 million years ago");
  assert.equal(said("66 million years ago"), "66 million years ago");
  for (const bad of ["", "soon", "1999-13-40", "2026-02-30", "1 Foo 1999", "12/13/14"]) assert.equal(readWhen(bad), null, bad);
  close(readWhen("1")!.at - readWhen("-1")!.at, 1);   // there was no year 0
  assert.ok(readWhen("1969-07-20 20:17")!.at > readWhen("1969-07-20 20:05")!.at);
  assert.equal(yearText(80), "80 CE");
});

test("the marks along a timeline are round, few, and say which year it is", () => {
  const at = (s: string) => readWhen(s)!.at;
  for (const [from, to] of [["1969-07-20 17:44", "1969-07-21 02:56"], ["2026-01-05", "2026-08-01"], ["1957", "1972"], ["-753", "476"], ["-3000", "2026"]]) {
    const ticks = ticksFor(at(from), at(to), 8);
    assert.ok(ticks.length >= 2 && ticks.length <= 9, `${from}: ${ticks.length}`);
    assert.ok(ticks.every((t) => t.at >= at(from) && t.at <= at(to)), from);
    assert.ok(/\d{3}/.test(ticks.map((t) => t.text).join()), `${from}: ${ticks.map((t) => t.text)}`);
  }
});

test("no event on a timeline covers another, and unreadable dates are named", () => {
  const many = line(...Array.from({ length: 30 }, (_, i) => ev(`Event number ${i}`, String(1990 + (i % 7)), i % 3 ? null : String(1992 + (i % 7)), i % 2 ? "One" : "Two")));
  for (const width of [600, 900, 1600]) {
    const { events, height } = layOut(many, width, wide);
    const boxes = events.map((e) => { const text = wide(e.label[0]); return { y: e.y, a: e.end ? e.textX - text : e.x, b: e.inside || e.end ? e.x + e.width : e.textX + text }; });
    boxes.forEach((p, i) => boxes.slice(i + 1).forEach((q) => assert.ok(Math.abs(p.y - q.y) >= ROW || p.b <= q.a || q.b <= p.a, `${width}: ${JSON.stringify([p, q])}`)));
    assert.ok(boxes.every((b) => b.a >= 0 && b.b <= width && b.y < height));
  }
  const phone = layOut(many, 360, wide);
  assert.ok(phone.tall && phone.events.every((e, i, all) => !i || e.y > all[i - 1].y));
  assert.deepEqual(layOut(line(ev("Fine", "1950"), ev("Lost", "someday")), 800, wide).undated, ["Lost"]);
  assert.equal(layOut(line(ev("Lost", "someday")), 800, wide).events.length, 0);
});

test("a timeline is a table, can be edited, and loses what is left out", () => {
  const spec = line(ev("Design", "2026-01", "2026-02", "Team A"), ev("Launch", "2026-03"));
  assert.deepEqual(fromGrid(spec, toGrid(spec)), spec);
  assert.equal(chartAsTable(spec).rows.length, 2);
  assert.match(copyText(spec), /Launch/);
  assert.deepEqual((change(spec, "leave_out", ["Launch"]) as { spec: Timeline }).spec.events.map((e) => e.label), ["Design"]);
});

const curve = (formula: string, more = {}) => ({ label: null, kind: "y" as const, formula, formula_y: null, start: null, end: null, dashed: false, ...more });
const plot = (curves: Plot["curves"], more: Partial<Plot> = {}): Plot => ({ component: "plot", title: "P", x_label: null, y_label: null, x_min: -5, x_max: 5, y_min: null, y_max: null, curves, marks: null, sliders: null, ...more });

test("a curve breaks where it jumps and nowhere else", () => {
  assert.equal(tracePieces(Math.tan, -6, 6, 700, 10).length, 5);
  assert.equal(tracePieces((x) => 1 / x, -5, 5, 701, 10).length, 2);
  assert.equal(tracePieces((x) => x ** 3 * 40, -5, 5, 700, 10).length, 1);
  assert.equal(tracePieces(Math.log, -5, 5, 700, 10).length, 1);
  assert.equal(tracePieces(Math.floor, 0.5, 4.5, 700, 4).length, 5);
});

test("axes are marked in round steps, or in parts of π", () => {
  assert.deepEqual([niceStep(10, 10), niceStep(9, 4), niceStep(0.07, 5)].map((n) => Number(n.toPrecision(3))), [1, 5, 0.02]);
  assert.ok(marksAlong(-2 * Math.PI, 2 * Math.PI, 10).some((m) => m.text === "−3π/2"));
  assert.deepEqual(marksAlong(0, 4, 5).map((m) => m.text), ["0", "1", "2", "3", "4"]);
  const [low, high] = reachOf(Array.from({ length: 500 }, (_, i) => Math.tan(i / 10)));
  assert.ok(high < 30 && low > -30);
});

test("marks follow the sliders, with the right slope and area", () => {
  close(areaUnder((x) => x ** 2, 0, 3), 9);
  close(slopeAt(Math.sin, 0), 1);
  const spec = plot([curve("a x^2")], { sliders: [{ name: "a", label: null, min: 0, max: 3, step: 1, value: 1 }], marks: [
    { kind: "tangent", curve: 1, x: "a", to: null, y: null, label: null }, { kind: "area", curve: 1, x: "0", to: "3", y: null, label: null }, { kind: "point", curve: 9, x: "1", to: null, y: null, label: "Lost" }] });
  assert.ok(validateSpec(spec).ok);
  const read = readPlot(spec);
  assert.deepEqual(marksAt(read, { a: 1 }).map((m) => m.text), ["slope 2", "area 9"]);
  assert.deepEqual(marksAt(read, { a: 2 }).map((m) => m.text), ["slope 8", "area 18"]);
  assert.deepEqual(troubles(read), ["Lost: it has no curve to sit on"]);
});

test("a formula that can't be read is named, and the others are drawn", () => {
  const read = readPlot(plot([curve("sin(x)"), curve("fetch(1)", { label: "Bad" }), curve("cos(t)", { kind: "parametric", label: "Half" })]));
  assert.ok(read.lines[0].f && !read.lines[1].f && !read.lines[2].f);
  assert.equal(troubles(read).length, 2);
  const round = readPlot(plot([curve("2 sin(3θ)", { kind: "polar" })]));
  assert.ok(round.lines[0].f);
  const f = firstFrame(plot([curve("2 sin(3θ)", { kind: "polar" })]), round, 800, 400);
  close((f.x1 - f.x0) / 800, (f.y1 - f.y0) / 400);
});

const P = (name: string, x: number, y: number, rule: Geometry["points"][number]["rule"] = "free", of: string[] = []) => ({ name, x, y, rule, of });
test("points keep their rules wherever the others are dragged", () => {
  const abc = ["A", "B", "C"];
  const spec: Geometry = { component: "geometry", title: "G", axes: false, note: null, shapes: [], points: [P("A", 0, 0), P("B", 8, 0), P("C", 2, 6), P("M", 0, 0, "midpoint", ["A", "B"]), P("F", 0, 0, "foot", ["C", "A", "B"]), P("G", 0, 0, "centroid", abc),
    P("O", 0, 0, "circumcenter", abc), P("I", 0, 0, "incenter", abc), P("H", 0, 0, "orthocenter", abc), P("Q", 3, 9, "on_circle", ["O", "A"]), P("S", 0, 0, "square_corner", ["A", "B"]), P("R", 0, 0, "parallelogram", ["A", "B", "C"]), P("X", 1, 2, "midpoint", ["A", "Nobody"])] };
  for (const dragged of [new Map(), new Map<string, XY>([["C", [7, 3]], ["A", [-1, 2]]])]) {
    const { spots, lost } = solve(spec, dragged);
    const at = (n: string) => spots.get(n)!;
    close(far(at("M"), at("A")), far(at("M"), at("B")));
    close(angleAt(at("C"), at("F"), at("B")), 90, 1e-4);
    for (const n of ["B", "C", "Q"]) close(far(at("O"), at(n)), far(at("O"), at("A")));
    close(angleAt(at("B"), at("A"), at("I")), angleAt(at("I"), at("A"), at("C")), 1e-4);
    close(at("H")[0] + 2 * at("O")[0], 3 * at("G")[0]);   // Euler's line
    close(angleAt(at("S"), at("A"), at("B")), 90, 1e-4);
    close(far(at("R"), at("B")), far(at("A"), at("C")));
    assert.deepEqual(lost, ["X"]);
  }
  assert.equal(areaOf([[0, 0], [4, 0], [4, 3]]), 6);
  assert.equal(measureOf("angle", [[1, 0], [0, 0], [0, 1]]), "90°");
});

const move = (part: string, more: Partial<Move>): Move => ({ part, x: null, y: null, rotate: null, scale: null, scale_y: null, opacity: null, along: null, start: 0, seconds: 1, ...more });
const scene: Scene = { component: "animation", title: "S", alt: "", width: 100, height: 100, loop: false, parts: [{ name: "Ball", svg: "<circle r='5'/>", x: 10, y: 10, note: null }, { name: null, svg: "<rect/>", x: null, y: null, note: null }],
  steps: [{ caption: "It goes right.", moves: [move("ball", { x: 40 }), move("Ball", { opacity: 0.5, start: 1 })] }, { caption: "It goes down, slowly, while you read this rather long caption to the end.", moves: [move("Ball", { y: 20, seconds: 0.01 }), move("Ghost", { x: 1 })] }] };

test("an animation can be shown at any moment", () => {
  assert.ok(validateSpec(scene).ok);
  const ball = (step: number, into: number) => posesAt(scene, [[10, 10], [50, 50]], step, into, () => null)[0];
  assert.equal(ball(0, 0).x, 0);
  close(ball(0, 0.5).x, 20);
  assert.equal(ball(0, 1).x, 40);
  assert.equal(ball(0, 9).opacity, 0.5);
  assert.deepEqual([ball(1, 0).x, ball(1, 0).y, ball(1, 0).opacity], [40, 20, 0.5]);   // what a step changed stays changed
  assert.deepEqual(strangers(scene), ["Ghost"]);
  const times = timesOf(scene.steps);
  assert.ok(times[1].length > 4, "there is time to read the caption");
  assert.deepEqual([stepAt(times, 0)[0], stepAt(times, times[1].from)[0], stepAt(times, 99)[0]], [0, 1, 1]);
  assert.deepEqual(partsOf(scene).map((p) => p.name), ["Ball"]);
  const along = posesAt({ ...scene, steps: [{ caption: "", moves: [move("Ball", { along: "M0 0" })] }] }, [[10, 10], [50, 50]], 0, 1, (_, share) => [100 * share, 0])[0];
  assert.deepEqual([along.x, along.y], [90, -10]);
});

test("names beside a picture never touch, and the AI is not sent the drawing", () => {
  const tags = Array.from({ length: 24 }, (_, i) => ({ name: `N${i}`, lines: i % 3 ? ["One"] : ["One", "Two"], at: [100 + i * 2, 50] as XY }));
  const placed = besides(tags, 200, 300, 90, 310);
  assert.equal(placed.length, 24);
  for (const right of [false, true]) {
    const side = placed.filter((t) => t.right === right).sort((a, b) => a.y - b.y);
    assert.ok(side.length > 8);
    side.forEach((t, i) => i && assert.ok(t.y - side[i - 1].y >= (t.lines.length + side[i - 1].lines.length) * 9.5));
  }
  const dots = spread([[5, 5], [5, 5], [6, 5]], 20);
  assert.ok(far(dots[0], dots[1]) > 15);
  assert.match(decodeURIComponent(inTheme('<rect fill="var(--mark)" stroke="var(--nothing, red)"/>', CHART_COLORS.light)), /fill="#005ed4" stroke="#16181d"/);
  const told = screenContext([{ id: "v1", component: "animation", prompt: "a ball", spec: scene, streaming: false } as never]);
  assert.ok(told.includes("Ball") && !told.includes("<circle"));
});

test("extreme numbers are refused or drawn, and never hang the page", () => {
  for (const [a, b] of [[1e17, 1e17 + 64], [-1e308, 1e308], [0, 1e-320], [5, 5]]) assert.ok(marksAlong(a, b, 8).length < 40);
  assert.ok(!drawable({ x0: 1e17, x1: 1e17 + 64, y0: 0, y1: 1 }) && !drawable({ x0: -1e308, x1: 1e308, y0: 0, y1: 1 }) && drawable({ x0: 0, x1: 1e-6, y0: 0, y1: 1e6 }));
  assert.equal(readWhen("100000000000000000"), null);
  let f = { x0: -1, x1: 1, y0: -1, y1: 1 };
  for (let i = 0; i < 500; i++) f = zoomAt(f, 0.6);
  assert.ok(drawable(f));
});

test("what is finished shows while the rest is being written", () => {
  const { steps, loop: _, ...start } = scene;
  const cut = { ...start, parts: [scene.parts[0], { name: "Half", svg: "<pa" }] };
  const shown = (spec: unknown) => { const v = validateSpec(finishedSoFar(spec)); return v.ok ? (v.spec as Scene) : null; };
  assert.deepEqual(shown(cut)!.parts, [scene.parts[0]]);
  assert.deepEqual(shown({ ...start, steps: [steps[0], { caption: "Ha" }] })!.steps, [steps[0]]);
  assert.equal(shown({ ...start, parts: [{ name: "Half" }] }), null);   // nothing yet: the page keeps its place
  assert.equal(finishedSoFar(undefined), undefined);
});
