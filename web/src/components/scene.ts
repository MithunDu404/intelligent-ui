import { pictureNames } from "../kinds.ts";
import type { Move, Scene, SceneStep } from "../visual-spec.gen.ts";
import type { XY } from "./plane-math.ts";

/** How far a part is from how it was drawn. */
export interface Pose { x: number; y: number; rotate: number; scale: number; scaleY: number; opacity: number }
export const AS_DRAWN: Pose = { x: 0, y: 0, rotate: 0, scale: 1, scaleY: 1, opacity: 1 };
/** A point some way (0 to 1) along an SVG path, or null when the path is no path. */
export type AlongPath = (path: string, share: number) => XY | null;

const AT_ONCE = 0.05;        // seconds: a move this short is how the step begins, not something to see
const PER_WORD = 0.3;        // seconds to read a word
const LOOK = 1.2;            // and to look up again
const MAX_STEP = 30;
const safe = (n: number) => (Number.isFinite(n) ? Math.min(MAX_STEP, Math.max(0, n)) : 0);

const motionOf = (s: SceneStep) => Math.max(0, ...s.moves.map((m) => safe(m.start) + safe(m.seconds)));
/** When each step begins and how long it lasts: never too short to read its caption. */
export function timesOf(steps: SceneStep[]): { from: number; length: number; motion: number }[] {
  let from = 0;
  return steps.map((s) => {
    const motion = motionOf(s);
    const step = { from, motion, length: Math.max(motion + 0.6, s.caption.split(/\s+/).length * PER_WORD + LOOK) };
    from += step.length;
    return step;
  });
}
/** Which step is on at a moment, and how far into it. */
export function stepAt(times: ReturnType<typeof timesOf>, at: number): [step: number, into: number] {
  const step = Math.max(0, times.filter((t) => t.from <= at + 1e-6).length - 1);
  return [step, at - (times[step]?.from ?? 0)];
}

const ease = (p: number) => (p < 0.5 ? 4 * p ** 3 : 1 - (-2 * p + 2) ** 3 / 2);
const key = (s: string) => s.trim().toLowerCase();

/** The part each move is about, by its place in the picture; -1 when there is none by that name. */
export function targetsOf(spec: Pick<Scene, "parts">): (m: Move) => number {
  const at = new Map<string, number>();
  const note = (name: string | null, i: number) => { if (name !== null && !at.has(key(name))) at.set(key(name), i); };
  pictureNames(spec).forEach(note);
  spec.parts.forEach((p, i) => note(p.name, i));
  return (m) => at.get(key(m.part)) ?? -1;
}
export const strangers = (spec: Scene) => { const target = targetsOf(spec); return [...new Set(spec.steps.flatMap((s) => s.moves.filter((m) => target(m) < 0).map((m) => m.part)))]; };

function moveBy(pose: Pose, from: Pose, m: Move, into: number, spot: XY, along: AlongPath): Pose {
  const [start, seconds] = [safe(m.start), safe(m.seconds)];
  if (into < start) return pose;
  const p = seconds <= AT_ONCE ? 1 : Math.min(1, (into - start) / seconds);
  const s = ease(p);
  const turns = m.rotate !== null && Math.abs(m.rotate - from.rotate) >= 360;
  const way = (now: number, startVal: number, to: number | null, share = s) =>
    (to === null || !Number.isFinite(to) ? now : startVal + (to - startVal) * share);
  const there = m.along ? along(m.along, s) : null;
  const entry = there ? along(m.along!, 0) : null;
  const x = there ? there[0] - spot[0] + (entry ? (from.x - (entry[0] - spot[0])) * (1 - s) : 0) : way(pose.x, from.x, m.x);
  const y = there ? there[1] - spot[1] + (entry ? (from.y - (entry[1] - spot[1])) * (1 - s) : 0) : way(pose.y, from.y, m.y);
  return {
    x,
    y,
    rotate: way(pose.rotate, from.rotate, m.rotate, turns ? p : s),
    scale: way(pose.scale, from.scale, m.scale),
    scaleY: way(pose.scaleY, from.scaleY, m.scale_y),
    opacity: Math.min(1, Math.max(0, way(pose.opacity, from.opacity, m.opacity))),
  };
}

/** Moves of one part may overlap. Each starts from where the earlier ones have brought it by then, and the one that ends last wins. */
function poseAfter(base: Pose, moves: Move[], into: number, spot: XY, along: AlongPath): Pose {
  const froms: Pose[] = [];
  const poseAt = (t: number) => froms.reduce((pose, from, k) => moveBy(pose, from, moves[k], t, spot, along), base);
  for (const m of moves) froms.push(poseAt(safe(m.start)));
  return poseAt(into);
}

const byEnd = (a: Move, b: Move) => (safe(a.start) + safe(a.seconds)) - (safe(b.start) + safe(b.seconds)) || safe(a.start) - safe(b.start);

/** Where every part is at a moment. It depends on nothing but the moment, so any part of the animation can be shown at once. */
export function posesAt(spec: Pick<Scene, "parts" | "steps">, spots: XY[], step: number, into: number, along: AlongPath): Pose[] {
  const poses = spec.parts.map(() => ({ ...AS_DRAWN }));
  const target = targetsOf(spec);
  spec.steps.slice(0, step + 1).forEach((s, i) => {
    const grouped = new Map<number, Move[]>();
    for (const m of [...s.moves].sort(byEnd)) {
      const to = target(m);
      if (to >= 0) grouped.set(to, [...(grouped.get(to) ?? []), m]);
    }
    const at = i < step ? Infinity : into;
    for (const [to, moves] of grouped) poses[to] = poseAfter(poses[to], moves, at, spots[to], along);
  });
  return poses;
}
