import { CannotDraw, MOST_TONES } from "../kinds.ts";
import type { Sound, Tone } from "../visual-spec.gen.ts";

const STEPS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const NAMES = ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"];
const LONGEST = 30;        // seconds
const RATE = 44_100;
const LOUDEST = 0.5;       // of what the speaker can do, however many tones sound together
const SOFTLY = 0.012;      // seconds to come in and go out, so nothing clicks

/** The pitch of a key of the piano, as MIDI counts them: 69 is A4. */
export const hertzOf = (note: number) => 440 * 2 ** ((note - 69) / 12);
/** "A4" is 440. Null when it isn't a note. */
export function hertz(note: string): number | null {
  const m = /^([A-G])([#♯b♭]?)(-?\d)$/.exec(note.trim().replace(/^[a-g]/, (c) => c.toUpperCase()));
  if (!m) return null;
  const key = STEPS[m[1]] + (m[2] === "#" || m[2] === "♯" ? 1 : m[2] ? -1 : 0) + (Number(m[3]) + 1) * 12;
  return hertzOf(key);
}
/** The note a pitch is, when it is one. */
export function noteOf(hz: number): string | null {
  const key = Math.round(69 + 12 * Math.log2(hz / 440));
  return Math.abs(hertzOf(key) / hz - 1) < 0.002 ? `${NAMES[((key % 12) + 12) % 12]}${Math.floor(key / 12) - 1}` : null;
}

export interface Played { label: string; hz: number | null; wave: Tone["wave"]; start: number; seconds: number; volume: number }
const within = (n: number, low: number, high: number) => Math.min(high, Math.max(low, Number.isFinite(n) ? n : low));

/** The tones as they will sound: in hearing range, not too loud and not too long. */
export function tonesOf(spec: Sound): Played[] {
  return (spec.tones ?? []).slice(0, MOST_TONES).map((t): Played => {
    const hz = t.note ? hertz(t.note) : t.hz;
    if (t.wave !== "noise" && !hz) throw new CannotDraw(t.note ? `"${t.note}" is not a note` : "one of its tones has no pitch");
    const start = within(t.start, 0, LONGEST);
    const pitch = t.wave === "noise" ? null : within(hz!, 20, 16_000);
    return { label: pitch ? noteOf(pitch) ?? `${Math.round(pitch * 10) / 10} Hz` : "Noise", hz: pitch, wave: t.wave, start, seconds: within(t.seconds, 0.02, LONGEST - start), volume: within(t.volume, 0, 1) };
  });
}
export const lengthOf = (tones: Played[]) => Math.max(0, ...tones.map((t) => t.start + t.seconds));

const shape: Record<Tone["wave"], (turn: number) => number> = {
  sine: (p) => Math.sin(2 * Math.PI * p), triangle: (p) => 1 - 4 * Math.abs(((p + 0.25) % 1) - 0.5), square: (p) => (p % 1 < 0.5 ? 0.7 : -0.7), sawtooth: (p) => 2 * ((p + 0.5) % 1) - 1, noise: () => Math.random() * 2 - 1,
};
export const waveAt = (wave: Tone["wave"], turns: number) => shape[wave](turns);

/** The sound itself, as numbers between -1 and 1. */
export function mix(tones: Played[], rate = RATE): Float32Array {
  const out = new Float32Array(Math.ceil((lengthOf(tones) + 0.05) * rate));
  for (const { hz, wave, start, seconds, volume } of tones) {
    const [from, count, soft] = [Math.round(start * rate), Math.round(seconds * rate), Math.min(SOFTLY, seconds / 3) * rate];
    for (let i = 0; i < count; i++) out[from + i] += shape[wave](((hz ?? 0) * i) / rate) * volume * Math.min(1, i / soft, (count - i) / soft);
  }
  const peak = out.reduce((n, v) => Math.max(n, Math.abs(v)), 0);
  const by = peak > LOUDEST ? LOUDEST / peak : 1;
  return by === 1 ? out : out.map((v) => v * by);
}

/** The sound as a .wav file, which every browser plays. */
export function asWav(samples: Float32Array, rate = RATE): Blob {
  const view = new DataView(new ArrayBuffer(44 + samples.length * 2));
  const word = (at: number, s: string) => [...s].forEach((ch, i) => view.setUint8(at + i, ch.charCodeAt(0)));
  word(0, "RIFF"); view.setUint32(4, 36 + samples.length * 2, true); word(8, "WAVEfmt "); view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, rate, true); view.setUint32(28, rate * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true); word(36, "data"); view.setUint32(40, samples.length * 2, true);
  samples.forEach((v, i) => view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, v)) * 32_767, true));
  return new Blob([view], { type: "audio/wav" });
}

/** How loud it is along the way, in `count` steps, the loudest being 1. */
export function loudness(samples: Float32Array, count: number): number[] {
  const size = samples.length / count;
  const out = Array.from({ length: count }, (_, i) => {
    let most = 0;
    for (let j = Math.floor(i * size); j < (i + 1) * size; j++) most = Math.max(most, Math.abs(samples[j] ?? 0));
    return most;
  });
  const peak = Math.max(...out) || 1;
  return out.map((v) => v / peak);
}

export const clock = (seconds: number) => {
  const s = Math.max(0, Math.round(seconds));
  return s >= 3600 ? `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};
