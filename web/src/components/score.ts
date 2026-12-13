import type { TuneObject } from "abcjs";
import { hertzOf, noteOf } from "./sound.ts";

export const RATE = 22_050;
const LONGEST = 240;          // seconds
const MOST = 3000;            // notes
const SOUNDING = 900;         // seconds of all notes together: working out more would hold up the page
const RING = 0.18;            // seconds a string goes on after the key is let go
const LOUDEST = 0.6;
/** The note and its overtones: how strong each is, and how fast it dies away. */
const TONES = [[1, 1, 1], [2, 0.42, 1.7], [3, 0.2, 2.4], [4, 0.1, 3.2], [5, 0.05, 4]];

/** A note as it sounds. `from` is where it stands in the source, which leads to its place on the page; the accompaniment has none. */
export interface Note { hz: number; start: number; seconds: number; volume: number; from: number | null }

/** The tune without what the app says itself, or that has no business in it. Only the first one, when there are more. */
export const cleanAbc = (abc: string, timed = false) => {
  const lines = abc.replace(/\\n/g, "\n").replace(/\r/g, "").replace(/^\s*%%begin(\w+)[^]*?^\s*%%end\1.*$/gm, "").split("\n").map((l) => l.trim()).filter((l) => l && !/^[TCOSZNBDFHGR]:(?!\|)/.test(l) && !/^%(?!%(score|staves)\b)/.test(l));
  const body = lines.findIndex((l) => /^K:/.test(l));
  const first = lines.findIndex((l) => /^X:/.test(l));
  const second = lines.findIndex((l, i) => i > first && /^X:/.test(l));
  return ["X:1", ...lines.slice(0, second < 0 || first < 0 ? undefined : second).filter((l, i) => !/^X:/.test(l) && !(timed && i < body && /^Q:/.test(l)))].join("\n");
};

/** Quarter notes a minute as beats a minute: in 6/8 a beat is three eighths, in 2/2 a half note. */
export const beatsOf = (quarters: number, tune: TuneObject) => quarters / (4 * tune.getBeatLength());
/** What is heard, in the order it is heard. `tempo` is in beats. A very long piece is `cut`. */
export function notesOf(tune: TuneObject, tempo: number): { notes: Note[]; cut: boolean } {
  const seconds = (wholes: number) => (wholes / tune.getBeatLength()) * (60 / tempo);
  const all = tune.setUpAudio({ qpm: tempo }).tracks.flat().flatMap((t): Note[] => (t.cmd !== "note" ? []
    : [{ hz: hertzOf(t.pitch + ((t as { cents?: number }).cents ?? 0) / 100), start: seconds(t.start), seconds: seconds(t.duration), volume: t.volume / 127, from: (t.startChar as number | undefined) ?? null }]))
    .sort((a, b) => a.start - b.start);
  let sounding = 0;
  const past = all.findIndex((n, i) => i >= MOST || n.start >= LONGEST || (sounding += n.seconds) > SOUNDING);
  return { notes: (past < 0 ? all : all.slice(0, past)).map((n) => ({ ...n, seconds: Math.min(n.seconds, LONGEST - n.start) })), cut: past >= 0 };
}
/** When each written note, also a tied or ornamented one, and each rest comes up. `times` are those abcjs works out for the same tempo. */
export interface Written { from: number; start: number; seconds: number }
export const writtenIn = (times: { milliseconds: number; startCharArray?: number[] }[]): Written[] =>
  times.flatMap((t, i) => (t.startCharArray ?? []).filter((c) => c !== undefined).map((from) => ({ from, start: t.milliseconds / 1000, seconds: ((times[i + 1]?.milliseconds ?? t.milliseconds) - t.milliseconds) / 1000 })));
export const endOf = (notes: Note[]) => notes.reduce((n, t) => Math.max(n, t.start + t.seconds), 0);
/** The notes in words, for those who can't see them. */
export function spoken(notes: Note[]): string {
  const together = new Map<number, string[]>();
  for (const n of notes.filter((n) => n.from !== null).slice(0, 120)) together.set(n.start, [...(together.get(n.start) ?? []), noteOf(n.hz) ?? `${Math.round(n.hz)} Hz`]);
  return [...together.values()].map((names) => names.join(" with ")).join(", ");
}

/** The notes on something like a piano: struck at once, and dying away, high ones sooner. */
export function perform(notes: Note[]): Float32Array {
  const out = new Float32Array(Math.ceil((endOf(notes) + RING + 0.05) * RATE));
  for (const { hz, start, seconds, volume } of notes) {
    const [from, held] = [Math.round(start * RATE), seconds * RATE];
    const count = Math.round((seconds + RING) * RATE);
    const fall = (0.9 + hz / 500) / RATE;
    for (const [times, strength, faster] of TONES) {
      if (hz * times > RATE / 2) continue;
      const step = (2 * Math.PI * hz * times) / RATE;
      const less = Math.exp(-fall * faster);
      for (let i = 0, loud = volume * strength; i < count; i++, loud *= less) {
        const touch = Math.min(1, i / 90) * (i > held ? Math.max(0, 1 - (i - held) / (RING * RATE)) : 1);
        out[from + i] += Math.sin(step * i) * loud * touch;
      }
    }
  }
  const peak = out.reduce((n, v) => Math.max(n, Math.abs(v)), 0);
  return peak ? out.map((v) => (v / peak) * LOUDEST) : out;
}
/** Bars that are too long or too short for the meter, counted from 1. The first and the last may be short. */
export function oddBars(times: { milliseconds: number; measureNumber?: number; millisecondsPerMeasure?: number }[], abc: string): number[] {
  if (/:\||\|\d|\[\d|::/.test(abc) || (abc.match(/\bQ:/g) ?? []).length > 1 || /\[Q:/.test(abc) || (abc.match(/\bM:/g) ?? []).length !== 1 || /M:\s*none/i.test(abc)) return [];   // repeats and changes of meter or tempo need more than this
  const starts: number[] = [];
  for (const t of times) if (t.measureNumber !== undefined && starts[t.measureNumber] === undefined) starts[t.measureNumber] = t.milliseconds;
  const whole = times.find((t) => t.millisecondsPerMeasure)?.millisecondsPerMeasure ?? 0;
  return starts.flatMap((from, i) => (i < starts.length - 1 && whole && (i ? Math.abs(starts[i + 1] - from - whole) : starts[1] - from - whole) > whole * 0.02 ? [i + 1] : []));
}
