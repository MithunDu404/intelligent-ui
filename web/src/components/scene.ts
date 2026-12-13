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

const motionOf = (s: SceneStep) => Math.min(MAX_STEP, Math.max(0, ...s.moves.map((m) => safe(m.start) + safe(m.seconds))));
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
export const targetOf = (spec: Pick<Scene, "parts">, m: Move) => spec.parts.findIndex((p) => p.name !== null && key(p.name) === key(m.part));
export const strangers = (spec: Scene) => [...new Set(spec.steps.flatMap((s) => s.moves.filter((m) => targetOf(spec, m) < 0).map((m) => m.part)))];

function moveBy(pose: Pose, m: Move, into: number, spot: XY, along: AlongPath) {
  const [start, seconds] = [safe(m.start), safe(m.seconds)];
  if (into < start) return;
  const p = seconds <= AT_ONCE ? 1 : Math.min(1, (into - start) / seconds);
  const turns = m.rotate !== null && Math.abs(m.rotate - pose.rotate) >= 360;
  const way = (from: number, to: number | null, share = ease(p)) => (to === null || !Number.isFinite(to) ? from : from + (to - from) * share);
  const there = m.along ? along(m.along, ease(p)) : null;
  pose.x = there ? there[0] - spot[0] : way(pose.x, m.x);
  pose.y = there ? there[1] - spot[1] : way(pose.y, m.y);
  pose.rotate = way(pose.rotate, m.rotate, turns ? p : ease(p));
  pose.scale = way(pose.scale, m.scale);
  pose.scaleY = way(pose.scaleY, m.scale_y);
  pose.opacity = Math.min(1, Math.max(0, way(pose.opacity, m.opacity)));
}

/** Where every part is at a moment. It depends on nothing but the moment, so any part of the animation can be shown at once. */
export function posesAt(spec: Pick<Scene, "parts" | "steps">, spots: XY[], step: number, into: number, along: AlongPath): Pose[] {
  const poses = spec.parts.map(() => ({ ...AS_DRAWN }));
  spec.steps.slice(0, step + 1).forEach((s, i) => {
    for (const m of [...s.moves].sort((a, b) => a.start - b.start)) {
      const to = targetOf(spec, m);
      if (to >= 0) moveBy(poses[to], m, i < step ? Infinity : into, spots[to], along);
    }
  });
  return poses;
}
