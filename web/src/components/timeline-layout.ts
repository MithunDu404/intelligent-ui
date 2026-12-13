import { uniqueNames } from "../spec-text.ts";
import type { Timeline } from "../visual-spec.gen.ts";
import { NOW, readWhen, ticksFor, whenText, yearText, type Tick, type When } from "../when.ts";

export interface Placed {
  name: string; label: string[]; date: string; note: string | null; lane: string | null;
  x: number; y: number; width: number;      // a bar when it lasted, and a dot when width is 0
  textX: number; end: boolean; inside: boolean;   // `end`: the text ends at textX, because there was no room after it
}
export interface Laid { events: Placed[]; lanes: { name: string; y: number }[]; ticks: { x: number; textX: number; text: string }[]; left: number; height: number; undated: string[]; tall: boolean }
type Measure = (text: string, weight: number) => number;

export const ROW = 32;
export const BAR = 24;
export const DATES = 92;       // px for the dates on a phone
export const LINE = 20;
const NARROW = 560;
const GAP = 10;
const PAD = 8;
const AXIS = 30;
const LANE_GAP = 14;
const DEEP = 100_000;          // years: longer than this, each step along the line is ten times as long ago

/** Words on lines that fit. */
export function folded(text: string, room: number, measure: Measure, weight = 600): string[] {
  const out: string[] = [];
  for (const word of text.split(/\s+/)) {
    const longer = out.length ? `${out.at(-1)} ${word}` : word;
    if (out.length && measure(longer, weight) <= room) out[out.length - 1] = longer;
    else out.push(word);
  }
  return out;
}

interface Dated { name: string; label: string; from: When; to: When | null; lane: string | null; note: string | null }

/** Puts every event where its date is. Nothing ever covers anything else: an event that would goes one row down. */
export function layOut(spec: Timeline, width: number, measure: Measure): Laid {
  const names = uniqueNames(spec.events.map((e) => e.label));
  const undated: string[] = [];
  const dated = spec.events.flatMap((e, i): Dated[] => {
    const from = readWhen(e.start);
    const to = e.end ? readWhen(e.end) : null;
    if (!from || (e.end && !to)) { undated.push(names[i]); return []; }
    return [{ name: names[i], label: e.label, from, to: to && to.at > from.at ? to : null, lane: e.lane, note: e.note }];
  }).sort((a, b) => a.from.at - b.from.at);
  const none = { events: [], lanes: [], ticks: [], left: 0, height: 0, undated, tall: width < NARROW };
  if (!dated.length) return none;

  const years = new Set(dated.flatMap((e) => [e.from.year, e.to?.year ?? e.from.year]));
  const days = new Set(dated.flatMap((e) => [e.from, e.to ?? e.from]).map((w) => [w.year, w.month, w.day].join("-")));
  const plain = days.size === 1 && dated.every((e) => e.from.time) ? "day" as const : years.size === 1 && dated.every((e) => e.from.month) ? "year" as const : undefined;
  const date = (e: Dated, short?: typeof plain) => (e.to ? `${whenText(e.from, short)} to ${whenText(e.to, short)}` : whenText(e.from, short));

  const least = dated[0].from.at;
  const most = Math.max(...dated.map((e) => (e.to ?? e.from).at));
  const deep = most - least > DEEP && most <= NOW + 1;

  if (width < NARROW) {   // on a phone time goes down, with more room where more of it passed
    const gaps = dated.map((e, i) => (i ? e.from.at - dated[i - 1].from.at : 0));
    const longest = Math.max(...gaps);
    let y = 14;
    const events = dated.map((e, i): Placed => {
      if (i) y += 12 + (longest ? Math.round(24 * Math.sqrt(gaps[i] / longest)) : 0);
      const label = folded(e.label, width - DATES - 34, measure);
      const when = folded(date(e, i ? plain : undefined), DATES - 8, measure, 500);
      const at = { name: e.name, label, date: when.join("\n"), note: e.note, lane: e.lane, x: DATES + 8, y, width: 0, textX: DATES + 26, end: false, inside: false };
      y += LINE * Math.max(label.length + (e.lane ? 1 : 0), when.length);
      return at;
    });
    return { ...none, events, height: y + 4 };
  }

  const lanes = [...new Set(dated.map((e) => e.lane))];
  const named = lanes.some(Boolean);
  const left = named ? Math.min(170, Math.max(...lanes.map((l) => measure(l ?? "", 600))) + 22) : PAD;
  const right = width - PAD - 6;
  const close = deep ? Math.max(1, (NOW + 1 - most) / 2) : 0;
  const place = (at: number) => (deep ? -Math.log10(NOW + 1 - at + close) : at);
  const [p0, p1] = [place(least), place(most)];
  const x = (at: number) => (p1 > p0 ? left + 6 + ((place(at) - p0) / (p1 - p0)) * (right - left - 12) : (left + right) / 2);

  let y = 10;
  const events: Placed[] = [];
  const heads: Laid["lanes"] = [];
  for (const lane of lanes) {
    const ends: number[] = [];   // how far each row of this lane is filled
    for (const e of dated.filter((d) => d.lane === lane)) {
      const from = x(e.from.at);
      const bar = e.to ? Math.max(6, x(e.to.at) - from) : 0;
      const text = measure(e.label, 600);
      const inside = bar > text + 2 * GAP;
      const after = from + bar + (bar ? 8 : 12);
      const end = !inside && after + text > right && from - 12 - text >= left;
      const [a, b] = inside ? [from, from + bar] : end ? [from - 12 - text, from + bar + 6] : [from - 6, after + text];
      let row = ends.findIndex((filled) => filled + GAP <= a);
      if (row < 0) row = ends.length;
      ends[row] = b;
      events.push({ name: e.name, label: [e.label], date: date(e), note: e.note, lane: e.lane, x: from, y: y + row * ROW + ROW / 2, width: bar, textX: inside ? from + GAP : end ? from - 12 : after, end, inside });
    }
    if (lane) heads.push({ name: lane, y: y + ROW / 2 });
    y += ends.length * ROW + LANE_GAP;
  }
  const room = Math.max(2, Math.floor((right - left) / 96));
  const round: Tick[] = deep
    ? Array.from({ length: 11 }, (_, i) => 10 ** i).filter((ago) => ago >= close * 2 && -ago >= least && -ago <= most).map((ago) => ({ at: -ago, text: yearText(-ago) }))
    : ticksFor(least, most, room);
  const step = Math.ceil(round.length / room);
  const ticks = round.filter((_, i) => i % step === 0).map((t) => {
    const half = measure(t.text, 500) / 2;
    return { x: x(t.at), text: t.text, textX: Math.max(left + half, Math.min(width - half, x(t.at))) };
  });
  return { ...none, events, lanes: heads, ticks, left, height: y - LANE_GAP + 8 + AXIS };
}
