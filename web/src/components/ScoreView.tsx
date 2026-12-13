import { useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import abcjs, { type TuneObject } from "abcjs";
import { CannotDraw } from "../kinds.ts";
import { useWidth } from "../use-width.ts";
import type { Score } from "../visual-spec.gen.ts";
import { RATE, cleanAbc, endOf, notesOf, oddBars, perform, spoken } from "./score.ts";
import { asWav } from "./sound.ts";
import { usePlayer } from "./use-player.tsx";

const TEMPO = { least: 30, usual: 100, most: 260 };
const PER_BAR = 165;          // px a bar needs to be read easily
const NARROW = { under: 520, scale: 0.8 };
const NEAR = 6;               // px beside a note that still count as the note
const SPEEDS = [[0.5, "Half"], [0.75, "Slower"], [1, "Full speed"]] as const;

/** Sheet music that plays. abcjs reads the notes and engraves them; the sound is made in the page. */
export default function ScoreView({ spec, streaming }: { spec: Score; streaming: boolean }) {
  const { ref, width } = useWidth();
  const page = useRef<HTMLDivElement>(null);
  const abc = useMemo(() => cleanAbc(spec.abc), [spec.abc]);
  const notes = useMemo(() => {
    if (streaming) return [];
    const tune = abcjs.renderAbc("*", abc)[0] as TuneObject | undefined;
    const own = /^Q:/m.test(abc) ? tune?.getBpm?.() : undefined;
    const found = tune ? notesOf(tune, Math.min(TEMPO.most, Math.max(TEMPO.least, spec.tempo ?? own ?? TEMPO.usual))) : [];
    const unreadable = (tune as { warnings?: string[] } | undefined)?.warnings?.length ?? 0;
    if (!found.length || unreadable > found.length || !/^K:/m.test(abc)) throw new CannotDraw("its notes can't be read");
    return found;
  }, [abc, spec.tempo, streaming]);

  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (!notes.length) return;
    const made = URL.createObjectURL(asWav(perform(notes), RATE));
    setUrl(made);
    return () => URL.revokeObjectURL(made);
  }, [notes]);
  const player = usePlayer(url, endOf(notes));
  const [speed, setSpeed] = useState(1);
  useEffect(() => { const a = player.audio.current; if (a) a.playbackRate = a.defaultPlaybackRate = speed; }, [speed, url, player.audio]);

  const [odd, setOdd] = useState<number[]>([]);
  const [unread, setUnread] = useState(false);
  const drawn = useRef(new Map<number, Element[]>());   // the notes on the page, by where they stand in the source
  const loaded = useRef(0);
  const [fonts, setFonts] = useState(0);
  useEffect(() => { void document.fonts.ready.then(() => setFonts(++loaded.current)); }, []);
  useLayoutEffect(() => {
    if (!width || streaming) return;
    const scale = width < NARROW.under ? NARROW.scale : 1;
    const bars = Math.max(1, Math.min(4, Math.floor(width / scale / PER_BAR)));
    const font = "Anek Devanagari Variable";
    const [tune] = abcjs.renderAbc(page.current!, abc, {
      add_classes: true, scale, staffwidth: width - 12, paddingleft: 2, paddingright: 10, paddingtop: 4, paddingbottom: 4, ariaLabel: `Sheet music. ${spec.title}`,
      wrap: { minSpacing: 1.4, maxSpacing: 2.8, preferredMeasuresPerLine: bars, lastLineLimit: 1 } as never,
      format: { gchordfont: `"${font}" 16 bold`, vocalfont: `"${font}" 16`, annotationfont: `"${font}" 15`, voicefont: `"${font}" 14`, measurefont: `"${font}" 13`, tempofont: `"${font}" 14` } as never,
    });
    page.current!.querySelector("svg")?.classList.add("picture", "score-picture");
    const times = new abcjs.TimingCallbacks(tune, { qpm: 60 }).noteTimings;
    drawn.current = new Map(times.flatMap((t) => (t.startCharArray ?? []).map((from, i) => [from, (t.elements?.[i] ?? []) as Element[]] as const)));
    setOdd(oddBars(times, abc));
    setUnread(!!(tune as { warnings?: string[] }).warnings?.length);
  }, [abc, width, streaming, fonts, spec.title]);

  const now = player.playing || player.at > 0 ? notes.filter((n) => n.from !== null && player.at >= n.start && player.at < n.start + n.seconds).map((n) => n.from!) : [];
  const lit = now.join();
  useLayoutEffect(() => {
    const on = lit.split(",").flatMap((from) => (from ? drawn.current.get(Number(from)) ?? [] : []));
    for (const el of on) el.classList.add("score-now");
    return () => { for (const el of on) el.classList.remove("score-now"); };
  }, [lit, width, fonts]);
  function press(e: MouseEvent) {
    const under = (el: Element) => { const r = el.getBoundingClientRect(); return e.clientX > r.left - NEAR && e.clientX < r.right + NEAR && e.clientY > r.top - NEAR && e.clientY < r.bottom + NEAR; };
    const from = [...drawn.current].find(([, els]) => els.some(under))?.[0];
    const note = from === undefined ? undefined : notes.find((n) => n.from === from);
    if (note) player.seek(note.start + 0.001);
  }

  return (
    <div className="score" role="group" aria-label={spec.title}>
      <div ref={ref}><div ref={page} className="score-page" onClick={press} /></div>
      {!streaming && player.bar(
        <span className="switch score-speed" role="group" aria-label="Speed">
          {SPEEDS.map(([rate, label]) => <button key={rate} type="button" aria-pressed={speed === rate} onClick={() => setSpeed(rate)}>{label}</button>)}
        </span>)}
      {spec.caption && <p className="media-about">{spec.caption}</p>}
      {!streaming && <p className="sr-only">The notes: {spoken(notes)}.</p>}
      {player.problem && <p className="problem" role="status">The sound couldn't be played: {player.problem}.</p>}
      {odd.length > 0 && <p className="problem" role="status">{odd.length === 1 ? `Bar ${odd[0]} doesn't` : `Bars ${odd.join(", ")} don't`} add up to the time signature, so something there may be wrong.</p>}
      {!odd.length && unread && <p className="problem" role="status">Some signs in it couldn't be read and are left out.</p>}
    </div>
  );
}
