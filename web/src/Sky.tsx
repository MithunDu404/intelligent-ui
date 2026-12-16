import { memo, useEffect, useRef, type CSSProperties } from "react";

interface Mote { x: number; y: number; size: number; alpha: number; rise: number; delay: number; blink: number; blinkAt: number; drift: number }

/** The same dust on every visit: a fixed seed. */
function motes(count: number, size: [number, number], rise: [number, number], seed: number): Mote[] {
  let s = seed;
  const r = () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
  return Array.from({ length: count }, () => ({
    x: r() * 100, y: r() * 100, size: size[0] + r() * r() * (size[1] - size[0]), alpha: 0.2 + r() * 0.7,
    rise: rise[0] + r() * (rise[1] - rise[0]), delay: -r() * 90, blink: 3 + r() * 5, blinkAt: -r() * 6, drift: (r() - 0.5) * 60,
  }));
}
const FAR = motes(110, [0.5, 1.3], [70, 120], 11);
const NEAR = motes(40, [1, 2.4], [35, 60], 29);

const style = (m: Mote): CSSProperties => ({
  left: `${m.x}%`, top: `${m.y}%`, width: m.size, height: m.size,
  ["--o" as string]: m.alpha, ["--rise" as string]: `${m.rise}s`, ["--late" as string]: `${m.delay}s`,
  ["--blink" as string]: `${m.blink}s`, ["--blink-at" as string]: `${m.blinkAt}s`, ["--dx" as string]: `${m.drift}px`, ["--g" as string]: `${m.size * 3}px`,
});

// Panels that catch the pointer's light, measured from their own corner: they slide in, so the window's corner won't do.
const LIT = ".side, .settings[open], .sheet[open], .menu, .figure";

/** The Stardust sky behind the whole app: haze, sunbeams in the light theme, two layers of dust, grain and a vignette. It moves a little with the pointer. */
export const Sky = memo(function Sky() {
  const sky = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!window.matchMedia("(pointer: fine)").matches) return;
    const far = sky.current?.querySelector<HTMLElement>(".sky-far"), near = sky.current?.querySelector<HTMLElement>(".sky-near");
    let frame = 0;
    const move = (e: PointerEvent) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        // Style is written to the few things that move, never to the page's root: that would restyle every element.
        const px = 0.5 - e.clientX / window.innerWidth, py = 0.5 - e.clientY / window.innerHeight;
        if (far) far.style.translate = `${(px * 12).toFixed(1)}px ${(py * 12).toFixed(1)}px`;
        if (near) near.style.translate = `${(px * 30).toFixed(1)}px ${(py * 30).toFixed(1)}px`;
        const panels = [...document.querySelectorAll<HTMLElement>(LIT)];
        const at = panels.map((el) => [el.getBoundingClientRect(), el.scrollTop] as const);   // read all, then write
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
        <i className="haze haze-1" /><i className="haze haze-2" />
        <i className="beam beam-1" /><i className="beam beam-2" /><i className="beam beam-3" />
        {FAR.map((m, i) => <i key={i} className="mote" style={style(m)} />)}
      </div>
      <div className="sky-near">
        {NEAR.map((m, i) => <i key={i} className="mote mote-near" style={style(m)} />)}
      </div>
      <svg className="grain"><filter id="sky-grain"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves={2} stitchTiles="stitch" /></filter><rect width="100%" height="100%" filter="url(#sky-grain)" /></svg>
      <i className="vignette" />
    </div>
  );
});
