import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { startsPlaying, stopsPlaying } from "../playing.ts";
import { clock } from "./sound.ts";

/** A sound with its Play button and where it is. It never plays until it is asked to. */
export function usePlayer(url: string | undefined, length: number) {
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [at, setAt] = useState(0);
  const [problem, setProblem] = useState("");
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
  const bar = (more?: ReactNode) => (
    <>
      <div className="scene-bar">
        <button type="button" className="btn" disabled={!url} onClick={play}>{playing ? "Pause" : "Play"}</button>
        <span className="scene-track"><input type="range" min={0} max={length} step={0.01} value={Math.min(at, length)} disabled={!url} aria-label="Where the sound is" aria-valuetext={clock(at)} onChange={(e) => seek(Number(e.target.value))} /></span>
        <span className="quiet scene-count">{clock(at)} of {clock(length)}</span>
        {more}
      </div>
      <audio ref={audio} src={url} preload="auto" onPlay={() => { setPlaying(true); setProblem(""); startsPlaying(stop); }} onPause={() => { setPlaying(false); stopsPlaying(stop); }} onEnded={() => { setPlaying(false); setAt(0); stopsPlaying(stop); }} />
    </>
  );
  return { audio, at, playing, problem, seek, bar };
}
