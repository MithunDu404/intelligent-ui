/** One clip plays at a time, and the microphone is told, so it doesn't take the clip for the user. */
let stopNow: (() => void) | null = null;
const listeners = new Set<(on: boolean) => void>();

export function startsPlaying(stop: () => void) {
  if (stopNow && stopNow !== stop) stopNow();
  stopNow = stop;
  listeners.forEach((l) => l(true));
}
export function stopsPlaying(stop: () => void) {
  if (stopNow !== stop) return;
  stopNow = null;
  listeners.forEach((l) => l(false));
}
export function onPlaying(listener: (on: boolean) => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
