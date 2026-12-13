import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import { partsOf } from "../edit-spec.ts";
import { CannotDraw } from "../kinds.ts";
import { usePicking } from "../pick.ts";
import { PickList } from "../PickList.tsx";
import { startsPlaying, stopsPlaying } from "../playing.ts";
import { measure, useWidth } from "../use-width.ts";
import type { Sound } from "../visual-spec.gen.ts";
import { Credit, ours } from "./Credit.tsx";
import { asWav, clock, lengthOf, loudness, mix, tonesOf, waveAt } from "./sound.ts";

const BAR = 4;            // px from one line of the sound to the next
const HIGH = 96;
const NOTE = 26;
const DRAWN = 150;        // seconds: a longer recording plays, but its shape is not worked out
const TURNS = 4;          // how many waves of a single tone are drawn

/** A sound: a recording the server found, or tones the page makes itself. It never plays until it is asked to. */
export default function SoundView({ spec, streaming }: { spec: Sound; streaming: boolean }) {
  const { ref, width } = useWidth();
  const { picked, toggle } = usePicking();
  const file = spec.found?.files[0] ?? null;
  const tones = useMemo(() => (streaming ? [] : tonesOf(spec)), [spec, streaming]);
  const src = ours(file?.src);
  if (!streaming && !tones.length && !src) throw new CannotDraw(spec.found?.problem ?? (spec.query ? "no free recording of it was found" : "it has no tones"));

  const audio = useRef<HTMLAudioElement>(null);
  const [url, setUrl] = useState<string>();
  const [samples, setSamples] = useState<Float32Array | null>(null);
  const [problem, setProblem] = useState("");
  const [playing, setPlaying] = useState(false);
  const [at, setAt] = useState(0);
  const length = tones.length ? lengthOf(tones) : file?.seconds ?? 0;

  useEffect(() => {
    let [gone, made] = [false, ""];
    if (!tones.length) setUrl(src);
    if (tones.length) { const s = mix(tones); setSamples(s); made = URL.createObjectURL(asWav(s)); setUrl(made); } else if (src && length > 0 && length <= DRAWN) {
      void (async () => {
        try {
          const res = await fetch(src);
          if (!res.ok) throw new Error(`it answered ${res.status}`);
          const sound = await new OfflineAudioContext(1, 1, 22_050).decodeAudioData(await res.arrayBuffer());
          if (!gone) setSamples(sound.getChannelData(0));
        } catch (e) { if (!gone) setProblem((e as Error).message); }
      })();
    }
    return () => { gone = true; if (made) URL.revokeObjectURL(made); };
  }, [tones, src, length]);

  const stop = useCallback(() => audio.current?.pause(), []);
  useEffect(() => () => stopsPlaying(stop), [stop]);
  useEffect(() => {
    if (!playing) return;
    let frame = requestAnimationFrame(function tick() { setAt(audio.current?.currentTime ?? 0); frame = requestAnimationFrame(tick); });
    return () => cancelAnimationFrame(frame);
  }, [playing]);
  function play() {
    if (playing) stop();
    else audio.current!.play().catch((e: Error) => setProblem(e.message));
  }
  const seek = (to: number) => { const t = Math.min(length, Math.max(0, to)); if (audio.current) audio.current.currentTime = t; setAt(t); };

  const pitches = [...new Set(tones.map((t) => t.hz))].sort((a, b) => (b ?? 0) - (a ?? 0));
  const single = tones.length > 0 && pitches.length === 1 && pitches[0] !== null;
  const roll = tones.length > 0 && !single;
  const left = roll ? Math.max(...tones.map((t) => measure(t.label, 500, 13))) + 14 : 0;
  const height = roll ? pitches.length * NOTE + 8 : HIGH;
  const x = (seconds: number) => left + (length ? (seconds / length) * (width - left) : 0);
  const loud = useMemo(() => (samples && width > 0 && !tones.length ? loudness(samples, Math.floor(width / BAR)) : []), [samples, width, tones]);
  const names = partsOf(spec).map((p) => p.name);
  const press = (e: MouseEvent<SVGSVGElement>) => seek(((e.clientX - e.currentTarget.getBoundingClientRect().left - left) / (width - left)) * length);
  const wave = single && width > 0 ? Array.from({ length: Math.round(width / 2) + 1 }, (_, i) => `${i * 2},${(HIGH / 2 - waveAt(tones[0].wave, (i * 2 * TURNS) / width) * HIGH * 0.4).toFixed(1)}`).join(" ") : "";
  return (
    <div className="sound" role="group" aria-label={spec.title}>
      <div ref={ref}>
        {width > 0 && (
          <svg className="picture sound-picture" width={width} height={height} aria-hidden="true" onClick={press}>
            <rect width={width} height={height} fill="transparent" />
            {loud.map((v, i) => { const h = Math.max(2, v * (HIGH - 8)); return <rect key={i} className={i * BAR < x(at) ? "sound-done" : "sound-ahead"} x={i * BAR} y={(HIGH - h) / 2} width={BAR - 1.5} height={h} rx={1} />; })}
            {!loud.length && !tones.length && <line className="sound-flat" x1={0} x2={width} y1={HIGH / 2} y2={HIGH / 2} />}
            {single && <><line className="timeline-grid" x1={0} x2={width} y1={HIGH / 2} y2={HIGH / 2} /><polyline className="sound-wave" points={wave} /></>}
            {roll && pitches.map((hz, row) => <g key={row}><line className="timeline-grid" x1={left} x2={width} y1={4 + (row + 0.5) * NOTE} y2={4 + (row + 0.5) * NOTE} /><text className="timeline-quiet" x={left - 8} y={9 + (row + 0.5) * NOTE} textAnchor="end">{tones.find((t) => t.hz === hz)!.label}</text></g>)}
            {roll && tones.map((t, i) => {
              const now = playing && at >= t.start && at < t.start + t.seconds;
              return <rect key={i} className={`sound-note${now ? " sound-now" : ""}${picked.includes(names[i]) ? " sound-on" : ""}`} x={x(t.start) + 1} y={4 + pitches.indexOf(t.hz) * NOTE + 4} width={Math.max(3, x(t.start + t.seconds) - x(t.start) - 2)} height={NOTE - 8} rx={4}
                onClick={(e) => { if (toggle) { e.stopPropagation(); toggle(names[i], e.shiftKey); } }} />;
            })}
            {!single && length > 0 && (tones.length > 0 || loud.length > 0) && <line className="sound-here" x1={x(at)} x2={x(at)} y1={0} y2={height} />}
          </svg>
        )}
      </div>
      {!streaming && <>
        <div className="scene-bar">
          <button type="button" className="btn" disabled={!url} onClick={play}>{playing ? "Pause" : "Play"}</button>
          <span className="scene-track"><input type="range" min={0} max={length} step={0.01} value={Math.min(at, length)} disabled={!url} aria-label="Where the sound is" aria-valuetext={clock(at)} onChange={(e) => seek(Number(e.target.value))} /></span>
          <span className="quiet scene-count">{clock(at)} of {clock(length)}</span>
        </div>
        <audio ref={audio} src={url} preload="auto" onPlay={() => { setPlaying(true); startsPlaying(stop); }} onPause={() => { setPlaying(false); stopsPlaying(stop); }} onEnded={() => { setPlaying(false); setAt(0); stopsPlaying(stop); }} />
      </>}
      <p className="media-about">{spec.caption}{single && <> <span className="quiet">{tones[0].label}{/Hz/.test(tones[0].label) ? "" : `, ${Math.round(tones[0].hz! * 10) / 10} Hz`}. The line shows {TURNS} of its waves, which take {Number(((TURNS / tones[0].hz!) * 1000).toPrecision(2))} milliseconds.</span></>}
        {file && <> <span className="quiet">{file.title}. <Credit file={file} /></span></>}</p>
      {problem && <p className="problem" role="status">{url && !tones.length ? "Its shape" : "The sound"} couldn't be opened: {problem}.</p>}
      {!streaming && tones.length > 0 && <PickList parts={partsOf(spec)} label={spec.title} spec={spec} />}
    </div>
  );
}
