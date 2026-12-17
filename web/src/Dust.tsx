import { memo, useEffect, useRef } from "react";
import { paper, tell, watchInk } from "./sky-host.ts";

/** The start page's sky: fine dust that only shows where the pointer's light falls, and swirls in its wake. Drawn in `sky-paint.ts`. */
export const Dust = memo(function Dust() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!;
    const [off, moved] = paper(canvas);
    tell({ kind: "dust", canvas: off, still: matchMedia("(prefers-reduced-motion: reduce)").matches }, moved);
    watchInk();
    let box = canvas.getBoundingClientRect();
    const fill = () => {
      box = canvas.getBoundingClientRect();
      tell({ kind: "dust-size", w: box.width, h: box.height, dpr: Math.min(devicePixelRatio || 1, 1.5) });
    };
    const place = () => { box = canvas.getBoundingClientRect(); };
    const point = (e: PointerEvent) => tell({ kind: "dust-point", x: e.clientX - box.left, y: e.clientY - box.top });
    // The voice lights the dust: VoiceLine sets --lv on the composer while talking.
    const composer = document.querySelector<HTMLElement>(".composer");
    const heard = new MutationObserver(() => tell({ kind: "dust-level", level: Number(composer?.style.getPropertyValue("--lv")) || 0 }));
    if (composer) heard.observe(composer, { attributes: true, attributeFilter: ["style"] });
    const sized = new ResizeObserver(fill);
    sized.observe(canvas);
    window.addEventListener("pointermove", point, { passive: true });
    window.addEventListener("pointerdown", point, { passive: true });
    window.addEventListener("scroll", place, { passive: true, capture: true });
    return () => {
      sized.disconnect(); heard.disconnect(); tell({ kind: "dust-stop" });
      window.removeEventListener("pointermove", point); window.removeEventListener("pointerdown", point);
      window.removeEventListener("scroll", place, { capture: true });
    };
  }, []);
  return <canvas ref={ref} className="dust" aria-hidden="true" />;
});
