const RAD = Math.PI / 180;

export type Vec = [x: number, y: number, z: number];
export interface Eye { lon: number; lat: number }

export const toVec = ({ lon, lat }: Eye): Vec => [Math.cos(lat * RAD) * Math.cos(lon * RAD), Math.cos(lat * RAD) * Math.sin(lon * RAD), Math.sin(lat * RAD)];
export const toEye = ([x, y, z]: Vec): Eye => ({ lon: Math.atan2(y, x) / RAD, lat: Math.atan2(z, Math.hypot(x, y)) / RAD });
export const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unit = (v: Vec): Vec => { const n = Math.hypot(...v); return [v[0] / n, v[1] / n, v[2] / n]; };

/** The shortest way round from `a` to `b`: how far, what it turns about, and the direction it starts in. */
export function wayRound(a: Vec, b: Vec) {
  const turn = cross(a, b);
  const axis = Math.hypot(...turn) > 1e-6 ? unit(turn) : unit(cross(a, Math.abs(a[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]));
  return { angle: Math.acos(Math.min(1, Math.max(-1, dot(a, b)))), axis, side: cross(axis, a) };
}
