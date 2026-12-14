import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { IconButton } from "../icons.tsx";
import { startsPlaying, stopsPlaying } from "../playing.ts";
import { clock } from "./sound.ts";

/** A sound with its Play button and where it is. It never plays until it is asked to. The arrow keys go from one of `stops` to the next, or a second on. */
export function usePlayer(url: string | undefined, known: number, stops: number[] = []) {
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [at, setAt] = useState(0);
  const [problem, setProblem] = useState("");
  const [found, setFound] = useState(0);
  const length = known || found;   // the file itself knows when nobody said
  const stop = useCallback(() => audio.current?.pause(), []);
  const ended = useCallback(() => { setPlaying(false); stopsPlaying(stop); }, [stop]);
  useEffect(() => { setAt(0); setProblem(""); setFound(0); return ended; }, [url, ended]);
  useEffect(() => {
    if (!playing) return;
    let frame = requestAnimationFrame(function tick() { setAt(audio.current?.currentTime ?? 0); frame = requestAnimationFrame(tick); });
    return () => cancelAnimationFrame(frame);
  }, [playing]);
  function play() {
    if (playing) stop();
    else audio.current!.play().catch((e: Error) => { if (e?.name !== "AbortError") setProblem(e?.message ?? String(e)); });
  }
  const seek = (to: number) => { const t = Math.min(length, Math.max(0, to)); if (audio.current) audio.current.currentTime = t; setAt(t); };
  function onKey(e: KeyboardEvent) {
    const by = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
    if (!by) return;
    e.preventDefault();
    seek((by > 0 ? stops.find((s) => s > at + 0.01) : stops.filter((s) => s < at - 0.01).at(-1)) ?? at + by);
  }
  const bar = (more?: ReactNode) => (
    <>
      <div className="scene-bar">
        <IconButton icon={playing ? "pause" : "play"} label={playing ? "Pause" : "Play"} className="play-btn" disabled={!url} onClick={play} />
        <span className="scene-track"><input type="range" min={0} max={length} step={0.01} value={Math.min(at, length)} disabled={!url} aria-label="Where the sound is" aria-valuetext={clock(at)} onChange={(e) => seek(Number(e.target.value))} onKeyDown={onKey} /></span>
        <span className="quiet scene-count">{clock(at)} of {clock(length)}</span>
        {more}
      </div>
      <audio ref={audio} src={url} preload={url?.startsWith("blob:") ? "auto" : "metadata"} onPlay={() => { setPlaying(true); setProblem(""); startsPlaying(stop); }} onPause={ended} onEnded={() => { ended(); setAt(0); }}
        onDurationChange={(e) => { if (Number.isFinite(e.currentTarget.duration)) setFound(e.currentTarget.duration); }} onError={() => { ended(); if (url) setProblem("the file can't be opened"); }} />
    </>
  );
  return { audio, at, length, playing, problem, seek, bar };
}
