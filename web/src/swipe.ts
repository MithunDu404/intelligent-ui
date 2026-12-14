const START = 8;
const FAR = 70;
const FAST = 0.5;   // pixels a millisecond

/** Lets a finger push a panel back where it came from. Returns the way to stop. */
export function swipeAway(el: HTMLElement, way: "down" | "left", close: () => void): () => void {
  let from: { x: number; y: number; at: number } | null = null;
  let moved = 0;
  let going = false;
  const onStart = (e: TouchEvent) => {
    let scrolled = false;
    for (let x = e.target as HTMLElement | null; x && way === "down"; x = x === el ? null : x.parentElement) scrolled ||= x.scrollTop > 0;
    const t = e.touches[0];
    from = scrolled || e.touches.length > 1 || (e.target as HTMLElement).closest("input, textarea, select") ? null : { x: t.clientX, y: t.clientY, at: e.timeStamp };
    moved = 0; going = false;
  };
  const onMove = (e: TouchEvent) => {
    if (!from) return;
    const [x, y] = [e.touches[0].clientX - from.x, e.touches[0].clientY - from.y];
    if (!going) {
      if (Math.max(Math.abs(x), Math.abs(y)) < START) return;
      if (way === "down" ? y < Math.abs(x) : -x < Math.abs(y)) { from = null; return; }
      going = true;
      el.style.transition = "none";
    }
    moved = Math.max(0, way === "down" ? y : -x);
    el.style.translate = way === "down" ? `0 ${moved}px` : `${-moved}px 0`;
  };
  const onEnd = (e: TouchEvent) => {
    if (going) {
      el.style.transition = ""; el.style.translate = "";
      if (moved > FAR || (moved > START && moved / (e.timeStamp - from!.at) > FAST)) close();
    }
    from = null; going = false;
  };
  el.addEventListener("touchstart", onStart, { passive: true });
  el.addEventListener("touchmove", onMove, { passive: true });
  el.addEventListener("touchend", onEnd);
  el.addEventListener("touchcancel", onEnd);
  return () => { el.removeEventListener("touchstart", onStart); el.removeEventListener("touchmove", onMove); el.removeEventListener("touchend", onEnd); el.removeEventListener("touchcancel", onEnd); };
}
