import { memo, useEffect, useRef } from "react";
import { paper, tell, watchInk } from "./sky-host.ts";

// Panels that catch the pointer's light, measured from their own corner: they slide in, so the window's corner won't do.
const LIT = ".side, .settings[open], .sheet[open], .menu, .figure";

/** The Stardust sky behind the whole app: haze, sunbeams in the light theme, two layers of dust (all drawn by `sky-paint.ts`), grain and a vignette. It moves a little with the pointer. */
export const Sky = memo(function Sky() {
  const sky = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const at = sky.current!, [farC, nearC] = at.querySelectorAll("canvas");
    const [far, a] = paper(farC), [near, b] = paper(nearC);
    tell({ kind: "sky", far, near, still: matchMedia("(prefers-reduced-motion: reduce)").matches }, [...a, ...b]);
    watchInk();
    const size = () => {
      const r = farC.getBoundingClientRect();
      tell({ kind: "sky-size", w: r.width, h: r.height, dpr: Math.min(devicePixelRatio || 1, 2), narrow: innerWidth <= 640 });
    };
    size();
    const sized = new ResizeObserver(size);
    sized.observe(farC);
    return () => sized.disconnect();
  }, []);
  useEffect(() => {
    if (!window.matchMedia("(pointer: fine)").matches) return;
    const far = sky.current?.querySelector<HTMLElement>(".sky-far"), near = sky.current?.querySelector<HTMLElement>(".sky-near");
    let frame = 0;
    const move = (e: PointerEvent) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        // Style is written to the few things that move, never to the page's root: that would restyle every element.
        // Read every place before writing anything: a read after a write makes the browser restyle the page there and then.
        const panels = [...document.querySelectorAll<HTMLElement>(LIT)];
        const at = panels.map((el) => [el.getBoundingClientRect(), el.scrollTop] as const);
        const px = 0.5 - e.clientX / window.innerWidth, py = 0.5 - e.clientY / window.innerHeight;
        if (far) far.style.translate = `${(px * 12).toFixed(1)}px ${(py * 12).toFixed(1)}px`;
        if (near) near.style.translate = `${(px * 30).toFixed(1)}px ${(py * 30).toFixed(1)}px`;
        panels.forEach((el, i) => {
          const [r, top] = at[i];
          if (r.bottom < 0 || r.top > window.innerHeight) return;
          el.style.setProperty("--lx", `${Math.round(e.clientX - r.left)}px`);
          el.style.setProperty("--ly", `${Math.round(e.clientY - r.top + top)}px`);
        });
      });
    };
    window.addEventListener("pointermove", move, { passive: true });
    return () => { window.removeEventListener("pointermove", move); cancelAnimationFrame(frame); };
  }, []);
  return (
    <div ref={sky} className="sky" aria-hidden="true">
      <div className="sky-far">
        <canvas className="motes" />
      </div>
      <div className="sky-near">
        <canvas className="motes" />
      </div>
      <svg className="grain"><filter id="sky-grain"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves={2} stitchTiles="stitch" /></filter><rect width="100%" height="100%" filter="url(#sky-grain)" /></svg>
      <i className="vignette" />
    </div>
  );
});
