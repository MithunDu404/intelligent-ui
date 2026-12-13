import { useEffect, useRef } from "react";
import { useReducedMotion, type UseVoiceAgent } from "voice-agent/react";
import { useTheme } from "./theme.ts";

const STEP = 4;          // px between samples
const SAMPLE_MS = 33;

/** The line above the text box. At rest it is a rule; while talking it is drawn from the real sound levels. */
export function VoiceLine({ agent }: { agent: UseVoiceAgent }) {
  const { on, phase } = agent;
  const session = agent.agent.session;
  const canvas = useRef<HTMLCanvasElement>(null);
  const theme = useTheme();
  const still = useReducedMotion();
  const samples = useRef<number[]>([]);
  const taken = useRef(0);

  useEffect(() => {
    const el = canvas.current;
    if (!on || !el) return;
    const ctx = el.getContext("2d")!;
    const color = getComputedStyle(el).color;
    let frame = 0;
    let last = 0;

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
      ctx.strokeStyle = color; ctx.lineWidth = 1.7; ctx.lineJoin = "round"; ctx.lineCap = "round";

      const { mic, out } = session.levels();
      const level = phase === "speaking" ? out : phase === "hearing" || phase === "listening" ? mic : 0;
      const data = samples.current;
      const before = data.at(-1) ?? 0;
      data.push(before + (Math.min(1, level) - before) * (level > before ? 0.6 : 0.3));
      taken.current++;
      const most = Math.ceil(w / STEP) + 1;
      if (data.length > most) data.splice(0, data.length - most);

      const mid = h / 2;
      ctx.beginPath();
      ctx.moveTo(0, mid);
      if (phase === "muted" || phase === "error") {
        ctx.lineTo(w / 2 - 16, mid); ctx.moveTo(w / 2 + 16, mid); ctx.lineTo(w, mid);
        ctx.stroke();
        return;
      }
      const ripple = phase === "thinking" && !still ? ((now / 1800) % 1) * (w + 160) - 80 : null;
      const first = taken.current - data.length;
      const left = w - (data.length - 1) * STEP;
      let [px, py] = [0, mid];
      for (let i = 0; i < data.length; i++) {
        const x = left + i * STEP;
        const n = first + i;
        const edge = Math.min(1, Math.max(0, x / 90), Math.max(0, (w - x) / 40));
        let y = data[i] * edge * (Math.sin(n * 1.25) * 0.75 + Math.sin(n * 0.47 + 1) * 0.45) * mid * 0.8;
        if (ripple !== null) y += Math.sin((x - ripple) * 0.14) * Math.exp(-(((x - ripple) / 42) ** 2)) * 9;
        ctx.quadraticCurveTo(px, py, (px + x) / 2, (py + mid + y) / 2);
        [px, py] = [x, mid + y];
      }
      ctx.lineTo(px, py);
      ctx.stroke();
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [on, phase, session, theme, still]);

  useEffect(() => { if (!on) samples.current = []; }, [on]);

  return (
    <div className={on ? "line line-live" : phase === "error" ? "line line-broken" : "line"} aria-hidden="true">
      {on && <canvas ref={canvas} />}
    </div>
  );
}
