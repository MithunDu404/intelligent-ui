import { useEffect, useState, type RefObject } from "react";
import { flushSync } from "react-dom";

/** What is not drawn yet, by its box. */
const waiting = new Map<Element, () => void>();
let watcher: IntersectionObserver | undefined;
let idle = false;
let printing = false;

if (typeof window !== "undefined") {
  window.addEventListener("beforeprint", () => { printing = true; flushSync(() => { for (const b of [...waiting.keys()]) go(b); }); });
  window.addEventListener("afterprint", () => { printing = false; });
}

function go(box: Element) {
  const draw = waiting.get(box);
  waiting.delete(box);
  watcher?.unobserve(box);
  draw?.();
}
const whenIdle = (run: () => void) => ("requestIdleCallback" in window ? requestIdleCallback(run) : setTimeout(run, 50));
/** The rest is drawn one at a time whenever the page has nothing else to do, so it is there before anyone scrolls to it. */
function later() {
  if (idle || !waiting.size) return;
  idle = true;
  whenIdle(() => { idle = false; const last = [...waiting.keys()].at(-1); if (last) go(last); later(); });
}

/** Draws something that takes long once its box is near the window, or the page is idle. The box must already have its size. */
export function whenNear(box: Element, draw: () => void): () => void {
  if (printing) { draw(); return () => {}; }
  watcher ??= new IntersectionObserver((seen) => { for (const s of seen) if (s.isIntersecting) go(s.target); later(); }, { rootMargin: "10% 0px" });
  waiting.set(box, draw);
  watcher.observe(box);
  return () => { waiting.delete(box); watcher!.unobserve(box); };
}

const drawn = new Set<string>();
const heights = new Map<string, number>();
export const heightOf = (id?: string) => heights.get(id ?? "");
/** Just before the page changes: how tall each visual is, so that its place is kept when its chat is opened again. */
export function noteHeights() {
  for (const el of document.querySelectorAll<HTMLElement>("[data-visual]")) if (drawn.has(el.dataset.visual!)) heights.set(el.dataset.visual!, el.offsetHeight);
}
/** Another chat was opened, so what it shows is drawn as it comes near. */
export const turnPage = () => drawn.clear();

/** Whether a visual can be drawn now: at once when `now`, or when it was on this page already. */
export function useNear(box: RefObject<Element | null>, id = "", now: boolean): boolean {
  const [near, setNear] = useState(() => now || drawn.has(id));
  useEffect(() => {
    if (!near) return whenNear(box.current!, () => setNear(true));
    drawn.add(id);
  }, [box, near, id]);
  return near;
}
