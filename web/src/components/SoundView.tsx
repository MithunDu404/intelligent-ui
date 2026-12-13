import { useEffect, useMemo, useState, type MouseEvent } from "react";
import { partsOf } from "../edit-spec.ts";
import { CannotDraw } from "../kinds.ts";
import { usePicking } from "../pick.ts";
import { PickList } from "../PickList.tsx";
import { measure, useWidth } from "../use-width.ts";
import type { Sound } from "../visual-spec.gen.ts";
import { Credit, ours } from "./Credit.tsx";
import { asWav, lengthOf, loudness, mix, tonesOf, waveAt } from "./sound.ts";
import { usePlayer } from "./use-player.tsx";

const BAR = 4;            // px from one line of the sound to the next
const HIGH = 96;
const NOTE = 26;
const DRAWN = 300;        // seconds: a longer recording plays, but its shape is not worked out
const TURNS = 4;          // how many waves of a single tone are drawn

/** A sound: a recording the server found, or tones the page makes itself. It never plays until it is asked to. */
export default function SoundView({ spec, streaming }: { spec: Sound; streaming: boolean }) {
  const { ref, width } = useWidth();
  const { picked, toggle } = usePicking();
  const tones = useMemo(() => (streaming ? [] : tonesOf(spec)), [spec, streaming]);
  const file = (!tones.length && spec.found?.files[0]) || null;   // with tones of its own, that is what is heard
  const src = ours(file?.src);
  if (!streaming && !tones.length && !src) throw new CannotDraw(spec.found?.problem ?? (spec.query ? "no free recording of it was found" : "it has no tones"));

  const [url, setUrl] = useState<string>();
  const [samples, setSamples] = useState<Float32Array | null>(null);
  const [problem, setProblem] = useState("");
  const known = tones.length ? lengthOf(tones) : file?.seconds ?? 0;

  useEffect(() => {
    const gone = new AbortController();
    let made = "";
    const play = (sound: Blob) => setUrl(made = URL.createObjectURL(sound));
    setSamples(null); setProblem(""); setUrl(tones.length ? undefined : src);
    if (tones.length) { const s = mix(tones); setSamples(s); play(asWav(s)); } else if (src && known > 0 && known <= DRAWN) {
      void (async () => {
        try {
          const res = await fetch(src, { signal: gone.signal });
          if (!res.ok) throw new Error(`it answered ${res.status}`);
          const sound = await res.blob();
          if (gone.signal.aborted) return;
          const a = player.audio.current;
          if (a?.paused && a.currentTime === 0) play(sound);   // or it would be fetched again. One that was started early goes on as it is
          const heard = await new OfflineAudioContext(1, 1, 22_050).decodeAudioData(await sound.arrayBuffer());
          if (!gone.signal.aborted) setSamples(heard.getChannelData(0));
        } catch (e) { if (!gone.signal.aborted) setProblem((e as Error).message); }
      })();
    }
    return () => { gone.abort(); if (made) URL.revokeObjectURL(made); };
  }, [tones, src, known]);   // eslint-disable-line react-hooks/exhaustive-deps

  const player = usePlayer(url, known, tones.map((t) => t.start).sort((a, b) => a - b));
  const { at, length, playing, seek } = player;

  const pitches = [...new Set(tones.map((t) => t.hz))].sort((a, b) => (b ?? 0) - (a ?? 0));
  const single = tones.length > 0 && pitches.length === 1 && pitches[0] !== null;
  const roll = tones.length > 0 && !single;
  const left = roll ? Math.max(...tones.map((t) => measure(t.label, 500, 13))) + 14 : 0;
  const height = roll ? pitches.length * NOTE + 8 : HIGH;
  const x = (seconds: number) => left + (length ? (seconds / length) * (width - left) : 0);
  const loud = useMemo(() => (samples && width > 0 && !tones.length ? loudness(samples, Math.floor(width / BAR)) : []), [samples, width, tones]);
  const names = partsOf(spec).map((p) => p.name);
  const press = (e: MouseEvent<SVGSVGElement>) => width > left && seek(((e.clientX - e.currentTarget.getBoundingClientRect().left - left) / (width - left)) * length);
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
            {!single && length > 0 && <line className="sound-here" x1={x(at)} x2={x(at)} y1={0} y2={height} />}
          </svg>
        )}
      </div>
      {!streaming && <>
        {player.bar()}
      </>}
      <p className="media-about">{spec.caption}{single && <> <span className="quiet">{tones[0].label}{/Hz/.test(tones[0].label) ? "" : `, ${Math.round(tones[0].hz! * 10) / 10} Hz`}. The line shows {TURNS} of its waves, which take {Number(((TURNS / tones[0].hz!) * 1000).toPrecision(2))} milliseconds.</span></>}
        {file && <> <span className="quiet">{file.title}. <Credit file={file} /></span></>}</p>
      {problem && <p className="problem" role="status">{url && !tones.length ? "Its shape" : "The sound"} couldn't be opened: {problem}.</p>}
      {player.problem && <p className="problem" role="status">The sound couldn't be played: {player.problem}.</p>}
      {!streaming && tones.length > 0 && <PickList parts={partsOf(spec)} label={spec.title} spec={spec} />}
    </div>
  );
}
