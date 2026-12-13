import type { TuneObject } from "abcjs";
import { hertzOf, noteOf } from "./sound.ts";

export const RATE = 22_050;
const LONGEST = 240;          // seconds
const MOST = 3000;            // notes
const SOUNDING = 900;         // seconds of all notes together: working out more would hold up the page
const RING = 0.18;            // seconds a string goes on after the key is let go
const LOUDEST = 0.6;
const QUARTERS = 4;           // in a whole note
/** The note and its overtones: how strong each is, and how fast it dies away. */
const TONES = [[1, 1, 1], [2, 0.42, 1.7], [3, 0.2, 2.4], [4, 0.1, 3.2], [5, 0.05, 4]];

/** A note as it sounds. `from` is where it stands in the source, which leads to its place on the page; the accompaniment has none. */
export interface Note { hz: number; start: number; seconds: number; volume: number; from: number | null }

/** The tune without what the app says itself, or that has no business in it. */
export const cleanAbc = (abc: string) => {
  const lines = abc.replace(/\\n/g, "\n").replace(/\r/g, "").split("\n").map((l) => l.trim()).filter((l) => l && !/^[TCOSZNBDFHGR]:(?!\|)/.test(l) && !/^%(?!%(score|staves)\b)/.test(l));
  return (/^X:/.test(lines[0] ?? "") ? lines : ["X:1", ...lines]).join("\n");
};

export function notesOf(tune: TuneObject, tempo: number): Note[] {
  const seconds = (wholes: number) => (wholes * QUARTERS * 60) / tempo;
  let all = 0;
  return tune.setUpAudio({}).tracks.flat().flatMap((t): Note[] => {
    if (t.cmd !== "note" || seconds(t.start) >= LONGEST) return [];
    const long = Math.min(seconds(t.duration), LONGEST - seconds(t.start));
    all += long;
    return all > SOUNDING ? [] : [{ hz: hertzOf(t.pitch), start: seconds(t.start), seconds: long, volume: t.volume / 127, from: (t.startChar as number | undefined) ?? null }];
  }).slice(0, MOST);
}
export const endOf = (notes: Note[]) => notes.reduce((n, t) => Math.max(n, t.start + t.seconds), 0);
/** The notes in words, for those who can't see them. */
export const spoken = (notes: Note[]) => notes.filter((n) => n.from !== null).slice(0, 120).map((n) => noteOf(n.hz)).join(", ");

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
  if (/:\||\|\d|\[\d|::/.test(abc) || (abc.match(/\bM:/g) ?? []).length !== 1 || /M:\s*none/i.test(abc)) return [];   // repeats and changes of meter need more than this
  const starts: number[] = [];
  for (const t of times) if (t.measureNumber !== undefined && starts[t.measureNumber] === undefined) starts[t.measureNumber] = t.milliseconds;
  const whole = times.find((t) => t.millisecondsPerMeasure)?.millisecondsPerMeasure ?? 0;
  return starts.flatMap((from, i) => (i > 0 && i < starts.length - 1 && whole && Math.abs(starts[i + 1] - from - whole) > whole * 0.02 ? [i + 1] : []));
}
