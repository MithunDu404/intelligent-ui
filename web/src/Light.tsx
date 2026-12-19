import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { useReducedMotion } from "voice-agent/react";

const SPEED = 150;           // px a second
const TAIL = 260;            // px behind the light
const STEPS = 48;            // places a second: a fast screen would redraw the page far more often for a light this soft
const PIECES = [0, 1, 2, 3, 4, 5, 6, 7];

/** The way round a rounded box, as places on its edge and how far along they are. */
export function wayRound(w: number, h: number, r: number): { x: number; y: number; far: number }[] {
  const corner = (x: number, y: number, from: number) => [0, 30, 60, 90].map((d) => ({ x: x + r * Math.cos(((from + d) * Math.PI) / 180), y: y + r * Math.sin(((from + d) * Math.PI) / 180) }));
  const points = [{ x: r, y: 0 }, ...corner(w - r, r, -90), ...corner(w - r, h - r, 0), ...corner(r, h - r, 90), ...corner(r, r, 180)];
  let far = 0;
  return points.map((p, i) => ({ ...p, far: (far += i ? Math.hypot(p.x - points[i - 1]!.x, p.y - points[i - 1]!.y) : 0) }));
}

/** A light with a tail that runs round the edge of what it holds. It moves as layers only, so the page has nothing to do for it. */
export function Light({ on, fast, children }: { on: boolean; fast: boolean; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const still = useReducedMotion();
  const running = useRef<Animation[]>([]);
  const pace = fast ? 3 : 1;
  const now = useRef(pace);
  now.current = pace;

  useEffect(() => {
    const el = box.current!;
    if (!on) return;
    const lay = () => {
      const { clientWidth: w, clientHeight: h } = el;
      if (!w || !h) return;
      const way = wayRound(w, h, Math.min(22, h / 2)), all = way.at(-1)!.far;
      const steps = Math.round((all / SPEED) * STEPS);
      const been = running.current[0]?.effect?.getComputedTiming().progress ?? 0.04;
      running.current.forEach((a) => a.cancel());
      running.current = [...el.querySelectorAll<HTMLElement>(".light > b")].map((b) => {
        const run = b.animate(way.map(({ x, y, far }) => ({ transform: `translate(${x}px, ${y}px)`, offset: far / all })), { duration: (all / SPEED) * 1000, iterations: Infinity, easing: `steps(${steps})` });
        const tail = Math.round(((Number(b.style.getPropertyValue("--back")) * TAIL) / all) * steps) / steps;
        run.currentTime = ((been - tail + 1) % 1) * (all / SPEED) * 1000;
        if (still) run.pause(); else run.playbackRate = now.current;
        return run;
      });
    };
    const size = new ResizeObserver(lay);
    size.observe(el);
    return () => { size.disconnect(); running.current.forEach((a) => a.cancel()); running.current = []; };
  }, [on, still]);
  useEffect(() => { if (!still) running.current.forEach((a) => a.updatePlaybackRate(pace)); }, [pace, still]);

  const light = (where: string) => on && <i className={`light ${where}`} aria-hidden="true">{PIECES.map((i) => <b key={i} style={{ "--back": i / PIECES.length } as CSSProperties} />)}</i>;
  return <div ref={box} className="lit" data-stay="box" data-from="bottom">{light("light-halo")}{children}{light("light-edge")}</div>;
}
