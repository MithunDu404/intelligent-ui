import { flushSync } from "react-dom";

/** What is not drawn yet, by its box. */
const waiting = new Map<Element, () => void>();
let watcher: IntersectionObserver | undefined;
let idle = false;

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
  if (!watcher) {
    watcher = new IntersectionObserver((seen) => { for (const s of seen) if (s.isIntersecting) go(s.target); later(); }, { rootMargin: "10% 0px" });
    window.addEventListener("beforeprint", () => flushSync(() => { for (const b of [...waiting.keys()]) go(b); }));
  }
  waiting.set(box, draw);
  watcher.observe(box);
  return () => { waiting.delete(box); watcher!.unobserve(box); };
}
