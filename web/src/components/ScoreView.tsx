import { useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import abcjs, { type TuneObject } from "abcjs";
import { CannotDraw } from "../kinds.ts";
import { useWidth } from "../use-width.ts";
import type { Score } from "../visual-spec.gen.ts";
import { still } from "../motion.ts";
import { RATE, beatsOf, cleanAbc, endOf, notesOf, oddBars, perform, spoken, writtenIn, type Written } from "./score.ts";
import { asWav, clock } from "./sound.ts";
import { usePlayer } from "./use-player.tsx";

const TEMPO = { least: 20, usual: 100, most: 260 };
const PER_BAR = 165;          // px a bar needs to be read easily
const NARROW = { under: 520, scale: 0.8 };
const NEAR = 6;               // px beside a note that still count as the note
const DOCK = 160;             // px at the bottom that the message box covers
const SPEEDS = [[0.5, "Half"], [0.75, "Slower"], [1, "Full speed"]] as const;

/** Sheet music that plays. abcjs reads the notes and engraves them; the sound is made in the page. */
export default function ScoreView({ spec, streaming }: { spec: Score; streaming: boolean }) {
  const { ref, width } = useWidth();
  const page = useRef<HTMLDivElement>(null);
  const abc = useMemo(() => cleanAbc(spec.abc, spec.tempo !== null), [spec.abc, spec.tempo]);   // with a tempo of its own, the one on the staff would only contradict it
  const { notes, cut, tempo } = useMemo(() => {
    if (streaming) return { notes: [], cut: false, tempo: TEMPO.usual };
    const tune = abcjs.renderAbc("*", abc)[0] as TuneObject | undefined;
    const own = /^Q:/m.test(abc) ? tune?.getBpm?.() : undefined;
    const tempo = Math.min(TEMPO.most, Math.max(TEMPO.least, Math.round(spec.tempo === null && own ? own : tune ? beatsOf(spec.tempo ?? TEMPO.usual, tune) : TEMPO.usual)));
    const { notes: found, cut } = tune ? notesOf(tune, tempo) : { notes: [], cut: false };
    const unreadable = (tune as { warnings?: string[] } | undefined)?.warnings?.length ?? 0;
    if (!found.length || unreadable > found.length || !/^K:/m.test(abc)) throw new CannotDraw("its notes can't be read");
    return { notes: found, cut, tempo };
  }, [abc, spec.tempo, streaming]);

  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (!notes.length) return;
    const made = URL.createObjectURL(asWav(perform(notes), RATE));
    setUrl(made);
    return () => { URL.revokeObjectURL(made); setUrl(undefined); };
  }, [notes]);
  const [written, setWritten] = useState<Written[]>([]);
  const player = usePlayer(url, endOf(notes), written.map((n) => n.start));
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
      add_classes: true, staffwidth: width / scale - 12, paddingleft: 2, paddingright: 10, paddingtop: 4, paddingbottom: 4, ariaLabel: `Sheet music. ${spec.title}`,
      wrap: { minSpacing: 1.4, maxSpacing: 2.8, preferredMeasuresPerLine: bars, lastLineLimit: 1 } as never,
      format: { gchordfont: `"${font}" 16 bold`, vocalfont: `"${font}" 16`, annotationfont: `"${font}" 15`, voicefont: `"${font}" 14`, measurefont: `"${font}" 13`, tempofont: `"${font}" 14` } as never,
    });
    const svg = page.current!.querySelector("svg")!;
    svg.classList.add("picture", "score-picture");
    const [w, h] = [svg.width.baseVal.value, svg.height.baseVal.value];
    svg.setAttribute("viewBox", `0 0 ${w} ${h}`);   // made smaller here: what abcjs does itself can't be saved as an image
    const by = Math.min(scale, width / w);
    svg.setAttribute("width", String(w * by));
    svg.setAttribute("height", String(h * by));
    page.current!.style.height = "";
    const times = new abcjs.TimingCallbacks(tune, { qpm: tempo }).noteTimings;
    setWritten(writtenIn(times));
    drawn.current = new Map(times.flatMap((t) => (t.startCharArray ?? []).map((from, i) => [from, (t.elements?.[i] ?? []) as Element[]] as const)));
    setOdd(oddBars(times, abc));
    setUnread(!!(tune as { warnings?: string[] }).warnings?.length);
  }, [abc, tempo, width, streaming, fonts, spec.title]);

  const now = player.playing || player.at > 0 ? [...notes, ...written].filter((n) => n.from !== null && player.at >= n.start - 0.002 && player.at < n.start + n.seconds - 0.002).map((n) => n.from!) : [];
  const lit = [...new Set(now)].join();
  useLayoutEffect(() => {
    const on = lit.split(",").flatMap((from) => (from ? drawn.current.get(Number(from)) ?? [] : []));
    for (const el of on) el.classList.add("score-now");
    const [staff, box] = [on[0]?.getBoundingClientRect(), page.current!.getBoundingClientRect()];
    if (player.playing && staff && box.bottom > 0 && box.top < innerHeight && (staff.top < 0 || staff.bottom > innerHeight - DOCK)) on[0].scrollIntoView({ block: "center", behavior: still() ? "auto" : "smooth" });
    return () => { for (const el of on) el.classList.remove("score-now"); };
  }, [lit, abc, tempo, width, fonts, spec.title]);   // eslint-disable-line react-hooks/exhaustive-deps
  function press(e: MouseEvent) {
    const under = (el: Element) => { const r = el.getBoundingClientRect(); return e.clientX > r.left - NEAR && e.clientX < r.right + NEAR && e.clientY > r.top - NEAR && e.clientY < r.bottom + NEAR; };
    const from = [...drawn.current].find(([, els]) => els.some(under))?.[0];
    const passes = written.filter((n) => n.from === from).sort((a, b) => Math.abs(a.start - player.at) - Math.abs(b.start - player.at));   // in a repeat, the one that is nearest
    if (passes.length) player.seek(passes[0].start);
  }

  return (
    <div className="score" role="group" aria-label={spec.title}>
      <div ref={ref}><div ref={page} className="score-page" onClick={press} /></div>
      {!streaming && player.bar(
        <span className="switch score-speed" role="group" aria-label="Speed">
          {SPEEDS.map(([rate, label]) => <button key={rate} type="button" aria-pressed={speed === rate} onClick={() => setSpeed(rate)}>{label}</button>)}
        </span>)}
      {!streaming && <p className="media-about">{spec.caption} <span className="quiet">{Math.round(tempo * speed)} beats a minute.{cut && ` Only the first ${clock(endOf(notes))} is played.`}</span></p>}
      {!streaming && <p className="sr-only">The notes: {spoken(notes)}.</p>}
      {player.problem && <p className="problem" role="status">The sound couldn't be played: {player.problem}.</p>}
      {odd.length > 0 && <p className="problem" role="status">{odd.length === 1 ? `Bar ${odd[0]} doesn't` : `Bars ${odd.join(", ")} don't`} add up to the time signature, so something there may be wrong.</p>}
      {!odd.length && unread && <p className="problem" role="status">Some signs in it couldn't be read and are left out.</p>}
    </div>
  );
}
