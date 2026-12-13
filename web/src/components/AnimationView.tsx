import { useEffect, useMemo, useRef, useState } from "react";
import { listed, partsOf } from "../edit-spec.ts";
import { keep, recall, still } from "../motion.ts";
import { usePicking } from "../pick.ts";
import { PickList } from "../PickList.tsx";
import type { Scene } from "../visual-spec.gen.ts";
import { spotOf } from "./picture.ts";
import type { XY } from "./plane-math.ts";
import { posesAt, stepAt, strangers, timesOf, type AlongPath } from "./scene.ts";
import { Stage } from "./Stage.tsx";

const FRAME = 0.05;      // seconds: the most one frame counts, so nothing jumps after a pause
const paths = new Map<string, SVGPathElement>();
const along: AlongPath = (d, share) => {
  let path = paths.get(d);
  if (!path) {
    path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", d);
    paths.set(d, path);
  }
  const length = path.getTotalLength();
  if (!length || !Number.isFinite(length)) return null;
  const { x, y } = path.getPointAtLength(length * share);
  return [x, y] as XY;
};

/** Something that happens in steps: parts that move, a caption for each step, and the controls to go through it. */
export default function AnimationView({ spec, streaming }: { spec: Scene; streaming: boolean }) {
  const { id, live } = usePicking();
  const calm = useRef(still()).current;
  const box = useRef<HTMLDivElement>(null);
  const times = useMemo(() => timesOf(spec.steps), [spec.steps]);
  const whole = times.length ? times.at(-1)!.from + times.at(-1)!.length : 0;
  const endOf = (step: number) => times[step].from + times[step].motion;
  const [at, setAt] = useState(() => recall<number>(`scene-${id}`) ?? 0);
  const [playing, setPlaying] = useState(false);
  const latest = useRef(at);
  latest.current = at;
  useEffect(() => () => keep(`scene-${id}`, latest.current), [id]);

  const started = useRef(at > 0);
  useEffect(() => {
    if (streaming || started.current || !times.length) return;
    started.current = true;
    if (calm) setAt(endOf(0)); else if (live === "data") setPlaying(true);
  }, [streaming, times]);   // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!playing) return;
    let [last, frame, seen] = [0, 0, true];
    const watch = new IntersectionObserver(([e]) => { seen = e.isIntersecting; });
    watch.observe(box.current!);
    const tick = (now: number) => {
      const passed = last && seen ? Math.min(FRAME, (now - last) / 1000) : 0;
      last = now;
      const next = latest.current + passed;
      if (next < whole) setAt(next); else if (spec.loop) setAt(0); else { setAt(whole); setPlaying(false); return; }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(frame); watch.disconnect(); };
  }, [playing, whole, spec.loop]);

  const [step, into] = stepAt(times, Math.min(at, whole));
  const spots = useMemo(() => spec.parts.map((p) => spotOf(p, spec.width, spec.height)), [spec]);
  const poses = posesAt(spec, spots, step, into, along);
  const missing = strangers(spec);
  const count = times.length;

  function go(to: number) {
    if (to < 0 || to >= count) return;
    if (calm) { setAt(endOf(to)); return; }
    setAt(times[to].from);
    setPlaying(true);
  }
  const back = () => go(!calm && into > 1 ? step : step - 1);
  function play() {
    if (!playing && at >= whole - 0.01) setAt(0);
    setPlaying(!playing);
  }
  return (
    <div ref={box} className="animation" role="group" aria-label={spec.title}>
      <Stage spec={spec} streaming={streaming} poses={poses} moving={playing && !calm} />
      {count > 0 && !streaming && <>
        <ol className="scene-captions" aria-live={playing ? "off" : "polite"}>
          {spec.steps.map((s, i) => <li key={i} className={i === step ? "scene-now" : undefined}>{s.caption}</li>)}
        </ol>
        <div className="scene-bar">
          {!calm && <button type="button" className="btn" onClick={play}>{playing ? "Pause" : at >= whole - 0.01 ? "Play again" : "Play"}</button>}
          <button type="button" className="link" aria-disabled={step === 0 && (calm || into <= 1)} onClick={back}>Back</button>
          <button type="button" className="link" aria-disabled={step === count - 1} onClick={() => go(step + 1)}>Next</button>
          <span className="scene-track">
            <input type="range" min={0} max={whole} step={0.01} value={Math.min(at, whole)} aria-label="Where the animation is" aria-valuetext={`Step ${step + 1} of ${count}`}
              onChange={(e) => { setPlaying(false); setAt(Number(e.target.value)); }} />
            <span aria-hidden="true">{times.slice(1).map((t, i) => <i key={i} style={{ left: `${(t.from / whole) * 100}%` }} />)}</span>
          </span>
          <span className="quiet scene-count">{step + 1} of {count}</span>
        </div>
      </>}
      {missing.length > 0 && !streaming && <p className="problem" role="status">{listed(missing)} {missing.length === 1 ? "was" : "were"} meant to move, but {missing.length === 1 ? "isn't" : "aren't"} in the drawing.</p>}
      {!streaming && <PickList parts={partsOf(spec)} label={spec.title} spec={spec} />}
    </div>
  );
}
