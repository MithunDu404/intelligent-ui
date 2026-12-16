import { useEffect, useRef } from "react";
import { useReducedMotion, type UseVoiceAgent } from "voice-agent/react";
import { useTheme } from "./theme.ts";

const STEP = 5;          // px between bars
const BAR = 2.5;
const SAMPLE_MS = 33;
const OPENS_MS = 280;

/** The voice in the text box while talking: a bar for each moment, a dot when quiet, from the real sound levels. The level also lights the box and the horizon (`--lv`). */
export function VoiceLine({ agent }: { agent: UseVoiceAgent }) {
  const { on, phase } = agent;
  const session = agent.agent.session;
  const canvas = useRef<HTMLCanvasElement>(null);
  const theme = useTheme();
  const still = useReducedMotion();
  const samples = useRef<number[]>([]);
  const opened = useRef(0);
  const gap = useRef(0);     // half the break in the middle while muted

  useEffect(() => {
    const el = canvas.current;
    if (!on || !el) return;
    const ctx = el.getContext("2d")!;
    const color = getComputedStyle(el).color;
    const lit = el.closest<HTMLElement>(".composer");
    let frame = 0;
    let last = 0;
    const begun = opened.current ||= performance.now();

    const draw = (now: number) => {
      frame = requestAnimationFrame(draw);
      if (now - last < (still ? 250 : SAMPLE_MS)) return;
      last = now;
      const { clientWidth: w, clientHeight: h } = el;
      const ratio = window.devicePixelRatio || 1;
      const [width, height] = [Math.round(w * ratio), Math.round(h * ratio)];
      if (el.width !== width || el.height !== height) { el.width = width; el.height = height; }
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.clearRect(0, 0, w, h);
      ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = 1.7; ctx.lineCap = "round";

      const { mic, out } = session.levels();
      const level = phase === "speaking" ? out : phase === "hearing" || phase === "listening" ? mic : 0;
      const data = samples.current;
      const before = data.at(-1) ?? 0;
      data.push(before + (Math.min(1, level) - before) * (level > before ? 0.6 : 0.3));
      const most = Math.ceil(w / STEP) + 1;
      if (data.length > most) data.splice(0, data.length - most);
      lit?.style.setProperty("--lv", data.at(-1)!.toFixed(2));

      const mid = h / 2;
      const parted = phase === "muted" || phase === "error" ? 16 : 0;
      gap.current = still || Math.abs(parted - gap.current) < 0.5 ? parted : gap.current + (parted - gap.current) * 0.4;
      const reach = still ? 1 : Math.min(1, (now - begun) / OPENS_MS);   // it opens from the middle
      ctx.beginPath();
      if (gap.current || reach < 1) {
        ctx.moveTo((w / 2) * (1 - reach), mid); ctx.lineTo(w / 2 - gap.current, mid);
        ctx.moveTo(w / 2 + gap.current, mid); ctx.lineTo((w / 2) * (1 + reach), mid);
        ctx.stroke();
        return;
      }
      const ripple = phase === "thinking" && !still ? ((now / 1800) % 1) * (w + 160) - 80 : null;
      const left = w - (data.length - 1) * STEP;
      for (let i = 0; i < data.length; i++) {
        const x = left + i * STEP;
        const edge = Math.min(1, Math.max(0, x / 90), Math.max(0, (w - x) / 40));
        let tall = data[i] * edge * h * 0.9;
        if (ripple !== null) tall += Math.exp(-(((x - ripple) / 42) ** 2)) * 14;
        ctx.globalAlpha = tall < 3 ? 0.35 * Math.max(edge, 0.2) : Math.min(1, 0.55 + data[i] * 0.6);
        tall = Math.max(BAR, tall);
        ctx.beginPath();
        ctx.roundRect(x - BAR / 2, mid - tall / 2, BAR, tall, BAR / 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    };
    frame = requestAnimationFrame(draw);
    return () => { cancelAnimationFrame(frame); lit?.style.removeProperty("--lv"); };
  }, [on, phase, session, theme, still]);

  useEffect(() => { if (!on) { samples.current = []; opened.current = 0; gap.current = 0; } }, [on]);

  return (
    <div className={`line line-${on ? "live" : phase === "error" ? "broken" : "off"}`} aria-hidden="true">
      {on && <canvas ref={canvas} />}
    </div>
  );
}
