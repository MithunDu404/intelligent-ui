import { memo, useEffect, useRef } from "react";

const LIGHT = 250;           // radius of the pool of light, in CSS pixels
const STILL_AFTER = 4000;    // ms without the pointer before the light drifts on its own

type Speck = { x: number; y: number; z: number; vx: number; vy: number; seed: number };

// A speck is drawn once and then copied, which is far cheaper than drawing a path for each one every frame.
function sprite(ink: string, kind: "dot" | "bokeh" | "glow", size: number) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d")!, h = size / 2;
  const grad = g.createRadialGradient(h, h, 0, h, h, h);
  const stops: [number, number][] = kind === "dot" ? [[0, 1], [0.18, 0.9], [0.45, 0.18], [1, 0]]
    : kind === "bokeh" ? [[0, 0.2], [0.72, 0.28], [0.86, 0.42], [1, 0]]   // a soft disc with a faint rim, as a lens draws it
    : [[0, 1], [0.35, 0.35], [1, 0]];
  for (const [at, a] of stops) grad.addColorStop(at, `rgb(${ink} / ${a})`);
  g.fillStyle = grad; g.fillRect(0, 0, size, size);
  return c;
}

/** The start page's sky: fine dust that only shows where the pointer's light falls, and swirls in its wake. */
export const Dust = memo(function Dust() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let w = 0, h = 0, dpr = 1, specks: Speck[] = [];
    let ink = "", glowA = 0, bokehA = 0;
    let dot = sprite("255 255 255", "dot", 64), bokeh = sprite("255 255 255", "bokeh", 64), glow = sprite("255 255 255", "glow", 256);

    const look = () => {
      const css = getComputedStyle(canvas), next = css.getPropertyValue("--speck").trim();
      glowA = Number(css.getPropertyValue("--speck-glow")) || 0;
      bokehA = Number(css.getPropertyValue("--speck-bokeh")) || 0;
      if (next && next !== ink) { ink = next; dot = sprite(ink, "dot", 64); bokeh = sprite(ink, "bokeh", 64); glow = sprite(ink, "glow", 256); }
    };
    const fill = () => {
      const r = canvas.getBoundingClientRect();
      box = r;
      dpr = Math.min(devicePixelRatio || 1, 1.5);
      w = r.width; h = r.height;
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
      const count = Math.min(w < 640 ? 220 : 480, Math.round((w * h) / 1700));
      specks = Array.from({ length: count }, () => ({ x: Math.random() * w, y: Math.random() * h, z: Math.pow(Math.random(), 1.6), vx: 0, vy: 0, seed: Math.random() * 1000 }));
      look();
    };

    // The light glides after the pointer on a spring, so its motion, and the wake it leaves, are smooth.
    const aim = { x: 0, y: 0, at: -STILL_AFTER };
    const light = { x: 0, y: 0, vx: 0, vy: 0, on: 0 };
    let box = canvas.getBoundingClientRect();
    const place = () => { box = canvas.getBoundingClientRect(); };
    const point = (e: PointerEvent) => { aim.x = e.clientX - box.left; aim.y = e.clientY - box.top; aim.at = performance.now(); };

    let frame = 0, last = performance.now(), t = 0, level = 0;
    const draw = (now: number) => {
      const dt = Math.min((now - last) / 16.67, 3); last = now; t += 1;
      if (t % 40 === 0) look();
      if (t % 6 === 0) level = Number(document.querySelector<HTMLElement>(".composer")?.style.getPropertyValue("--lv")) || 0;

      const wandering = now - aim.at > STILL_AFTER;
      const tx = wandering ? w * (0.5 + 0.3 * Math.sin(now / 9000)) : aim.x;
      const ty = wandering ? h * (0.24 + 0.09 * Math.sin(now / 4500)) : aim.y;
      light.vx += ((tx - light.x) * 0.09 - light.vx * 0.42) * dt;
      light.vy += ((ty - light.y) * 0.09 - light.vy * 0.42) * dt;
      light.x += light.vx * dt; light.y += light.vy * dt;
      light.on += ((wandering ? 0.75 : 1) - light.on) * 0.04 * dt;
      const speed = Math.min(Math.hypot(light.vx, light.vy), 40);

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      if (glowA > 0) {
        ctx.globalAlpha = glowA * light.on;
        ctx.drawImage(glow, light.x - LIGHT * 1.3, light.y - LIGHT * 1.3, LIGHT * 2.6, LIGHT * 2.6);
      }
      const stir = 1 + level * 5, px = (light.x - w / 2) / w, py = (light.y - h / 2) / h, s = now * 0.00025, damp = Math.pow(0.95, dt);
      for (const p of specks) {
        // a slow current, so the dust meanders like air instead of rising in lines
        const fx = Math.sin(p.y * 0.006 + s + p.seed) * 0.05, fy = -0.07 - Math.cos(p.x * 0.005 - s * 1.3 + p.seed) * 0.04;
        const sx = p.x - px * 30 * p.z, sy = p.y - py * 18 * p.z;   // near specks shift more as the light moves: depth
        const dx = sx - light.x, dy = sy - light.y, d2 = dx * dx + dy * dy;
        const d = d2 < LIGHT * LIGHT ? Math.sqrt(d2) : LIGHT, near = 1 - d / LIGHT;
        if (near > 0 && speed > 0.5) {   // the moving light drags the air along and curls it round
          const k = near * near * (0.3 + p.z) * 0.02 * dt, inv = 1 / (d || 1);
          p.vx += (light.vx - dy * inv * speed * 0.4) * k;
          p.vy += (light.vy + dx * inv * speed * 0.4) * k;
        }
        p.vx *= damp; p.vy *= damp;
        if (!still) { p.x += (p.vx + fx * stir) * dt; p.y += (p.vy + fy * (0.4 + p.z) * stir) * dt; }
        if (p.y < -10) { p.y = h + 10; p.x = Math.random() * w; } else if (p.y > h + 10) p.y = -10;
        if (p.x < -10) p.x = w + 10; else if (p.x > w + 10) p.x = -10;

        const lit = near * (0.35 + 0.65 * near) * light.on;
        const a = (0.04 + lit * 0.95) * (0.7 + 0.3 * Math.sin(now * 0.0016 + p.seed)) * (0.35 + 0.65 * p.z);
        if (a < 0.03) continue;
        const size = (1.6 + p.z * 4.2) * (1 + lit * 0.5);
        ctx.globalAlpha = a;
        const v = Math.hypot(p.vx, p.vy);
        if (v > 1.2) {   // a fast speck stretches into a short streak along its path
          const stretch = Math.min(v * 1.6, 9), c = p.vx / v, sn = p.vy / v;
          ctx.setTransform(c * dpr, sn * dpr, -sn * dpr, c * dpr, sx * dpr, sy * dpr);
          ctx.drawImage(dot, -size / 2 - stretch, -size / 2, size + stretch * 2, size);
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        } else ctx.drawImage(dot, sx - size / 2, sy - size / 2, size, size);
        if (bokehA > 0 && lit > 0.45 && p.z > 0.6) {   // the nearest, best-lit specks fall out of focus
          const b = size * 3.4;
          ctx.globalAlpha = a * bokehA;
          ctx.drawImage(bokeh, sx - b / 2, sy - b / 2, b, b);
        }
      }
      ctx.globalAlpha = 1;
      if (!still) frame = requestAnimationFrame(draw);
    };

    fill();
    light.x = w / 2; light.y = h * 0.25;
    const sized = new ResizeObserver(fill);
    sized.observe(canvas);
    window.addEventListener("pointermove", point, { passive: true });
    window.addEventListener("pointerdown", point, { passive: true });
    window.addEventListener("scroll", place, { passive: true, capture: true });
    frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame); sized.disconnect();
      window.removeEventListener("pointermove", point); window.removeEventListener("pointerdown", point);
      window.removeEventListener("scroll", place, { capture: true });
    };
  }, []);
  return <canvas ref={ref} className="dust" aria-hidden="true" />;
});
