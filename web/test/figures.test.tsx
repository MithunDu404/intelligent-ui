import assert from "node:assert/strict";
import { test } from "node:test";
import { COUNT, figure, HIGH, pairs, WIDE } from "../src/figures.ts";
import { wayRound } from "../src/Light.tsx";

const ink = { sea: [1, 1, 1], land: [2, 2, 2], soft: [3, 3, 3], sun: [4, 4, 4], ink: [5, 5, 5], page: [6, 6, 6] } as Parameters<typeof figure>[2];
const TIMES = Array.from({ length: 80 }, (_, i) => i * 0.35);

test("start page: every figure stays inside its canvas, with the same pills at any time", () => {
  for (let n = 0; n < COUNT; n++) for (const t of TIMES) {
    const pills = figure(n, t, ink);
    assert.equal(pills.length, figure(n, 0, ink).length);
    for (const p of pills) {
      assert.ok([p.x, p.y, p.long, p.thick, p.turn].every(Number.isFinite), `figure ${n} at ${t}`);
      const [w, h] = [(Math.abs(Math.cos(p.turn)) * (p.long - p.thick) + p.thick) / 2, (Math.abs(Math.sin(p.turn)) * (p.long - p.thick) + p.thick) / 2];
      assert.ok(Math.abs(p.x) + w <= WIDE / 2 && p.y + h <= HIGH, `figure ${n} at ${t}: ${JSON.stringify(p)}`);
    }
  }
});

test("start page: a figure turns into any other without losing or adding a pill", () => {
  for (let a = 0; a < COUNT; a++) for (let b = 0; b < COUNT; b++) {
    const [from, to] = [figure(a, 3, ink), figure(b, 0, ink)], moves = pairs(from, to);
    const seen = (pills: typeof from) => pills.flatMap((p, i) => (p.long > 0.5 ? [i] : []));
    for (const i of seen(to)) assert.ok(moves.some((m) => m.b === i));
    for (const i of seen(from)) assert.ok(moves.some((m) => m.a === i));
  }
});

test("the light goes once round the text box and ends where it began", () => {
  const way = wayRound(820, 56, 22), round = 2 * (820 - 44) + 2 * (56 - 44) + 2 * Math.PI * 22;
  assert.deepEqual([way[0]!.x, way[0]!.y].map(Math.round), [way.at(-1)!.x, way.at(-1)!.y].map(Math.round));
  assert.ok(Math.abs(way.at(-1)!.far - round) < 3);
  assert.ok(way.every((p, i) => !i || p.far >= way[i - 1]!.far));
});
