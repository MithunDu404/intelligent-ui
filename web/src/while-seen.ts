const LONGEST = 0.05;   // seconds: after a pause it goes on from where it was

/** Runs `step` on each frame while the box is on the screen, with the seconds since the last one, until it returns false. Returns the way to stop. */
export function whileSeen(box: Element, step: (passed: number) => boolean | void): () => void {
  let [last, frame, seen] = [0, 0, true];
  const watch = new IntersectionObserver(([e]) => { seen = e.isIntersecting; });
  watch.observe(box);
  const tick = (now: number) => {
    const passed = last ? Math.min(LONGEST, (now - last) / 1000) : 0;
    last = now;
    if (seen && step(passed) === false) return;
    frame = requestAnimationFrame(tick);
  };
  frame = requestAnimationFrame(tick);
  return () => { cancelAnimationFrame(frame); watch.disconnect(); };
}
