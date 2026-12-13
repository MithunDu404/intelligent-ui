import { useCallback, useEffect, useRef, useState } from "react";
import { CannotDraw } from "../kinds.ts";
import { startsPlaying, stopsPlaying } from "../playing.ts";
import type { Video } from "../visual-spec.gen.ts";
import { Credit, ours } from "./Credit.tsx";
import { clock } from "./sound.ts";

const YOUTUBE_ID = /^[\w-]{11}$/;

/** A video someone else made. Nothing is asked of YouTube until the user presses play. */
export default function VideoView({ spec, streaming }: { spec: Video; streaming: boolean }) {
  const [open, setOpen] = useState(false);
  const player = useRef<HTMLVideoElement>(null);
  const stop = useCallback(() => { if (player.current) player.current.pause(); else setOpen(false); }, []);
  useEffect(() => () => stopsPlaying(stop), [stop]);
  const file = spec.found?.files[0];
  const youtube = file?.youtube && YOUTUBE_ID.test(file.youtube) ? file.youtube : null;
  if (!streaming && !youtube && !ours(file?.src)) throw new CannotDraw(spec.found?.problem ?? "no free video of it was found");
  if (!file) return <div className="video-box" aria-busy="true"><p className="quiet small">Looking for a video</p></div>;
  const start = Math.max(0, Math.floor(spec.start ?? 0));
  const name = file.title ?? spec.title;
  return (
    <div className="video" role="group" aria-label={spec.title}>
      <div className="video-box">
        {!open ? (
          <button type="button" className="video-poster" aria-label={`Play ${name}`} onClick={() => { setOpen(true); startsPlaying(stop); }}>
            {ours(file.poster) && <img src={ours(file.poster)} alt="" />}
            <span className="video-play" aria-hidden="true"><svg width="26" height="26" viewBox="0 0 24 24"><path d="M7 4.5v15l12.5-7.5z" fill="currentColor" /></svg></span>
            {file.seconds !== null && <span className="video-time">{clock(file.seconds)}</span>}
          </button>
        ) : youtube ? (
          <iframe title={name} src={`https://www.youtube-nocookie.com/embed/${youtube}?autoplay=1&rel=0&start=${start}`} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin" sandbox="allow-scripts allow-same-origin allow-presentation allow-popups" />
        ) : (
          <video ref={player} controls autoPlay playsInline src={`${ours(file.src)}${start ? `#t=${start}` : ""}`} aria-label={name} onPlay={() => startsPlaying(stop)} onPause={() => stopsPlaying(stop)} onEnded={() => stopsPlaying(stop)} />
        )}
      </div>
      <p className="media-about">{spec.caption} <span className="quiet">{name}. <Credit file={file} at={youtube ? "YouTube" : undefined} /></span>
        {open && youtube && <> <button type="button" className="link" onClick={() => { setOpen(false); stopsPlaying(stop); }}>Close the video</button></>}</p>
      {spec.found?.problem && <p className="problem" role="status">{spec.found.problem}.</p>}
    </div>
  );
}
