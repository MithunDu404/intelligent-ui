import { useCallback, useEffect, useRef, useState } from "react";
import { CannotDraw } from "../kinds.ts";
import { startsPlaying, stopsPlaying } from "../playing.ts";
import type { Video } from "../visual-spec.gen.ts";
import { Credit, ours } from "./Credit.tsx";
import { clock } from "./sound.ts";

const YOUTUBE_ID = /^[\w-]{11}$/;
const YOUTUBE = "https://www.youtube-nocookie.com";
const [ENDED, PLAYING, PAUSED] = [0, 1, 2];   // as YouTube's player counts them

/** A video someone else made. Nothing is asked of YouTube until the user presses play. */
export default function VideoView({ spec, streaming }: { spec: Video; streaming: boolean }) {
  const file = spec.found?.files[0];
  const youtube = file?.youtube && YOUTUBE_ID.test(file.youtube) ? file.youtube : null;
  const which = youtube ?? file?.src ?? undefined;
  const [opened, setOpened] = useState<string>();
  const [trouble, setTrouble] = useState("");
  const open = !!which && opened === which;   // another video waits for its own press
  const player = useRef<HTMLVideoElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const tell = (message: object) => frame.current?.contentWindow?.postMessage(JSON.stringify({ id: 1, channel: "widget", ...message }), YOUTUBE);
  const stop = useCallback(() => { player.current?.pause(); tell({ event: "command", func: "pauseVideo", args: [] }); }, []);
  useEffect(() => () => stopsPlaying(stop), [stop, which]);
  useEffect(() => {
    if (!open || !youtube) return;
    const hear = (e: MessageEvent) => {
      if (e.origin !== YOUTUBE || e.source !== frame.current?.contentWindow || typeof e.data !== "string") return;
      let msg: { event?: string; info?: { playerState?: number } | number } | null;
      try { msg = JSON.parse(e.data); } catch { return; }
      if (!msg || typeof msg !== "object") return;
      const { event, info } = msg;
      if (event === "onError") { stopsPlaying(stop); setTrouble(info === 101 || info === 150 ? "its maker doesn't let other pages show it. It can be watched on YouTube" : "YouTube can't play it"); }
      const state = typeof info === "object" ? info?.playerState : undefined;
      if (state === PLAYING) startsPlaying(stop); else if (state === PAUSED || state === ENDED) stopsPlaying(stop);
    };
    addEventListener("message", hear);
    return () => removeEventListener("message", hear);
  }, [open, youtube, stop]);
  if (!streaming && !youtube && !ours(file?.src)) throw new CannotDraw(spec.found?.problem ?? "no free video of it was found");
  if (!file) return <div className="video-box" aria-busy="true"><p className="quiet small">Looking for a video</p></div>;
  const start = Math.max(0, Math.floor(spec.start ?? 0));
  const name = file.title ?? spec.title;
  return (
    <div className="video" role="group" aria-label={spec.title}>
      <div className="video-box">
        {!open ? (
          <button type="button" className="video-poster" aria-label={`Play ${name}`} onClick={() => { setTrouble(""); setOpened(which); if (youtube) startsPlaying(stop); }}>
            {ours(file.poster) && <img src={ours(file.poster)} alt="" />}
            <span className="video-play" aria-hidden="true"><svg width="26" height="26" viewBox="0 0 24 24"><path d="M7 4.5v15l12.5-7.5z" fill="currentColor" /></svg></span>
            {file.seconds !== null && <span className="video-time">{clock(file.seconds)}</span>}
          </button>
        ) : youtube ? (
          <iframe ref={frame} title={name} src={`${YOUTUBE}/embed/${youtube}?autoplay=1&rel=0&start=${start}&enablejsapi=1&origin=${encodeURIComponent(location.origin)}`}
            onLoad={() => { tell({ event: "listening" }); tell({ event: "command", func: "addEventListener", args: ["onError"] }); }} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin" sandbox="allow-scripts allow-same-origin allow-presentation allow-popups allow-popups-to-escape-sandbox" />
        ) : (
          <video ref={player} controls autoPlay playsInline src={`${ours(file.src)}${start ? `#t=${start}` : ""}`} aria-label={name} onPlay={() => startsPlaying(stop)} onPause={() => stopsPlaying(stop)} onEnded={() => stopsPlaying(stop)} onError={() => { stopsPlaying(stop); setTrouble("the file can't be opened"); }} />
        )}
      </div>
      <p className="media-about">{spec.caption} <span className="quiet">{name}. <Credit file={file} at={youtube ? "YouTube" : undefined} /></span>
        {open && youtube && <> <button type="button" className="link" onClick={() => { setOpened(undefined); stopsPlaying(stop); }}>Close the video</button></>}</p>
      {open && trouble && <p className="problem" role="status">The video didn't play: {trouble}.</p>}
      {spec.found?.problem && <p className="problem" role="status">{spec.found.problem}.</p>}
    </div>
  );
}
