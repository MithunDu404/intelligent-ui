import { uniqueNames } from "../spec-text.ts";
import type { Timeline } from "../visual-spec.gen.ts";
import { NOW, readWhen, ticksFor, when, whenText, yearText, type Tick, type When } from "../when.ts";

export interface Placed {
  name: string; label: string[]; date: string; note: string | null; lane: string | null;
  x: number; y: number; width: number; span?: number;      // a bar when it lasted, and a dot when width is 0
  textX: number; end: boolean; inside: boolean;   // `end`: the text ends at textX, because there was no room after it
}
export interface Laid {
  events: Placed[]; lanes: { name: string; lines: string[]; y: number }[];
  ticks: { x: number; textX: number; text: string }[]; left: number; height: number;
  undated: string[]; badStarts: string[]; badEnds: string[]; tall: boolean;
}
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
const ONGOING = /^(present|now|ongoing)$/i;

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

interface Dated { name: string; label: string; from: When; to: When | null; endWord?: string; lane: string | null; note: string | null }

/** Puts every event where its date is. Nothing ever covers anything else: an event that would goes one row down. */
export function layOut(spec: Timeline, width: number, measure: Measure): Laid {
  const names = uniqueNames(spec.events.map((e) => e.label));
  const undated: string[] = [];
  const badStarts: string[] = [];
  const badEnds: string[] = [];
  const today = new Date();
  const dated = spec.events.flatMap((e, i): Dated[] => {
    const from = readWhen(e.start);
    if (!from) {
      undated.push(names[i]);
      badStarts.push(`${names[i]} (${e.start})`);
      return [];
    }
    let to: When | null = null;
    let endWord: string | undefined;
    if (e.end) {
      const trimmed = e.end.trim();
      if (ONGOING.test(trimmed)) {
        to = when(today.getFullYear(), today.getMonth() + 1, today.getDate());
        endWord = trimmed.toLowerCase();
      } else {
        to = readWhen(e.end);
      }
      if (!to) {
        badEnds.push(`${names[i]} (${e.end})`);
      } else if (to.at < from.at) {
        badEnds.push(`${names[i]} (${e.end} is before ${e.start})`);
        to = null;
        endWord = undefined;
      } else if (to.at === from.at) {
        to = null;
        endWord = undefined;
      }
    }
    return [{ name: names[i], label: e.label, from, to, endWord, lane: e.lane, note: e.note }];
  }).sort((a, b) => a.from.at - b.from.at);
  const none: Laid = { events: [], lanes: [], ticks: [], left: 0, height: 0, undated, badStarts, badEnds, tall: width < NARROW };
  if (!dated.length) return none;

  const years = new Set(dated.flatMap((e) => [e.from.year, e.to?.year ?? e.from.year]));
  const days = new Set(dated.flatMap((e) => [e.from, e.to ?? e.from]).map((w) => [w.year, w.month, w.day].join("-")));
  const plain = days.size === 1 && dated.every((e) => e.from.time) ? "day" as const : years.size === 1 && dated.every((e) => e.from.month) ? "year" as const : undefined;
  const partText = (w: When, short?: typeof plain) => `${w.circa ? "c. " : ""}${whenText(w, short)}`;
  const date = (e: Dated, short?: typeof plain) => (e.to ? `${partText(e.from, short)} to ${e.endWord ?? partText(e.to, short)}` : partText(e.from, short));

  const least = dated[0].from.at;
  const most = Math.max(...dated.map((e) => (e.to ?? e.from).at));
  const deep = most - least > DEEP;

  if (width < NARROW) {   // on a phone time goes down, with more room where more of it passed
    const gaps = dated.map((e, i) => (i ? e.from.at - dated[i - 1].from.at : 0));
    const longest = Math.max(...gaps);
    let y = 14;
    const events = dated.map((e, i): Placed => {
      if (i) y += 12 + (longest ? Math.round(24 * Math.sqrt(gaps[i] / longest)) : 0);
      const label = folded(e.label, width - DATES - 34, measure);
      const whenLines = folded(date(e, i ? plain : undefined), DATES - 8, measure, 500);
      const laneLines = e.lane ? folded(e.lane, width - DATES - 34, measure, 500) : [];
      const rows = Math.max(label.length + laneLines.length, whenLines.length);
      const at: Placed = {
        name: e.name, label, date: whenLines.join("\n"), note: e.note, lane: e.lane ? laneLines.join("\n") : null,
        x: DATES + 8, y, width: e.to ? 10 : 0, ...(e.to && { span: Math.max(BAR, rows * LINE - 2) }),
        textX: DATES + 26, end: false, inside: false,
      };
      y += LINE * rows;
      return at;
    });
    return { ...none, events, height: y + 4 };
  }

  const lanes = [...new Set(dated.map((e) => e.lane))];
  const named = lanes.some(Boolean);
  const left = named ? Math.min(170, Math.max(...lanes.map((l) => measure(l ?? "", 600))) + 22) : PAD;
  const right = width - PAD - 6;
  const close = deep && most <= NOW ? Math.max(1, (NOW + 1 - most) / 2) : 0;
  const place = (at: number) => (!deep ? at : at > NOW ? Math.log10(1 + at - NOW) : -Math.log10(1 + NOW - at + close));
  const [p0, p1] = [place(least), place(most)];
  const x = (at: number) => (p1 > p0 ? left + 6 + ((place(at) - p0) / (p1 - p0)) * (right - left - 12) : (left + right) / 2);

  let y = 10;
  const events: Placed[] = [];
  const heads: Laid["lanes"] = [];
  for (const lane of lanes) {
    const ends: number[] = [];   // how far each row of this lane is filled
    const rowHeights: number[] = [];
    const laneEvents: (Omit<Placed, "y"> & { row: number })[] = [];
    for (const e of dated.filter((d) => d.lane === lane)) {
      const from = x(e.from.at);
      const bar = e.to ? Math.max(6, x(e.to.at) - from) : 0;
      const text = measure(e.label, 600);
      const inside = bar > text + 2 * GAP;
      const after = from + bar + (bar ? 8 : 12);
      let label = [e.label];
      let end = false;
      let textX = after;
      let a = from - 6;
      let b = after + text;
      if (inside) {
        textX = from + GAP;
        a = from;
        b = from + bar;
      } else if (after + text <= right) {
        textX = after;
      } else if (from - 12 - text >= left) {
        end = true;
        textX = from - 12;
        a = from - 12 - text;
        b = from + bar + 6;
      } else {
        const leftRoom = from - 12 - left;
        const rightRoom = right - after;
        end = leftRoom > rightRoom;
        label = folded(e.label, Math.max(60, end ? leftRoom : rightRoom), measure, 600);
        const w = Math.max(...label.map((l) => measure(l, 600)));
        textX = end ? from - 12 : after;
        a = end ? from - 12 - w : from - 6;
        b = end ? from + bar + 6 : after + w;
      }
      let row = ends.findIndex((filled) => filled + GAP <= a);
      if (row < 0) row = ends.length;
      ends[row] = b;
      rowHeights[row] = Math.max(rowHeights[row] ?? ROW, label.length * LINE + 8);
      laneEvents.push({ name: e.name, label, date: date(e), note: e.note, lane: e.lane, x: from, row, width: bar, textX, end, inside });
    }
    const rowY: number[] = [];
    let ry = y;
    for (let r = 0; r < rowHeights.length; r++) {
      rowY[r] = ry + ROW / 2;
      ry += rowHeights[r];
    }
    for (const { row, ...ev } of laneEvents) events.push({ ...ev, y: rowY[row] });
    const laneLines = lane ? folded(lane, Math.max(40, left - 22), measure, 600) : [];
    if (lane) heads.push({ name: lane, lines: laneLines, y: y + ROW / 2 });
    y = Math.max(ry, y + laneLines.length * LINE + 8) + LANE_GAP;
  }
  const room = Math.max(2, Math.floor((right - left) / 96));
  const placeTicks = (candidates: Tick[], minGap = 0): Laid["ticks"] => {
    let prevX = -Infinity;
    let prevEnd = -Infinity;
    const out: Laid["ticks"] = [];
    for (const t of candidates) {
      const tx = x(t.at);
      const half = measure(t.text, 500) / 2;
      const textX = Math.max(left + half, Math.min(width - half, tx));
      if (tx - prevX >= minGap && textX - half >= prevEnd + 10) {
        out.push({ x: tx, text: t.text, textX });
        prevX = tx;
        prevEnd = textX + half;
      }
    }
    return out;
  };
  let ticks: Laid["ticks"];
  if (deep) {
    const marks: Tick[] = [];
    for (let k = 11; k >= 6; k--) {
      const w = when(Math.round(NOW - 10 ** k - 1));
      if (w) marks.push({ at: w.at, text: yearText(w.year) });
    }
    for (const yr of [-100_000, -10_000, -1000, 1, 1000, 1900, 2000, NOW]) {
      const w = when(yr);
      if (w) marks.push({ at: w.at, text: yearText(w.year) });
    }
    if (most > NOW) {
      for (let k = 1; k <= 11; k++) {
        const w = when(Math.round(NOW + 10 ** k));
        if (w) marks.push({ at: w.at, text: yearText(w.year) });
      }
    }
    const inRange = marks.filter((t) => t.at >= least && t.at <= most).sort((a, b) => a.at - b.at);
    ticks = placeTicks(inRange, (right - left) / room);
  } else {
    const round = ticksFor(least, most, room);
    const step = Math.ceil(round.length / room);
    ticks = placeTicks(round.filter((_, i) => i % step === 0));
  }
  return { ...none, events, lanes: heads, ticks, left, height: y - LANE_GAP + 8 + AXIS };
}
