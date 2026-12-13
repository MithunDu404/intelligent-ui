/** Dates from minutes to billions of years. JavaScript's own can't hold most of history, so a moment here is a number of years. */
export interface When { at: number; year: number; month?: number; day?: number; time?: string; circa?: boolean; ago?: number }

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTH_NAMES = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const BIG: Record<string, number> = { thousand: 1e3, million: 1e6, billion: 1e9 };
const FAR = 100_000;   // years: from here on "so many years ago" says more than a year does
const OLDEST = 1e11;   // years
export const NOW = new Date().getFullYear();

const leap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
const daysIn = (y: number, m: number) => DAYS[m - 1] + (m === 2 && leap(y) ? 1 : 0);
const matchMonth = (s: string) => {
  const low = s.toLowerCase();
  if (low === "sept") return 9;
  return low.length >= 3 ? MONTH_NAMES.findIndex((m) => m.startsWith(low)) + 1 : 0;
};

export function when(year: number, month?: number, day?: number, time?: string, circa?: boolean): When | null {
  if (!year || Math.abs(year) > OLDEST) return null;
  const whole = year < 0 ? year + 1 : year;   // there was no year 0: 1 BCE is followed by 1 CE
  if (month !== undefined && (month < 1 || month > 12)) return null;
  if (day !== undefined && (day < 1 || day > daysIn(whole, month!))) return null;
  const [h, min] = (time ?? "0:0").split(":").map(Number);
  if (h > 23 || min > 59) return null;
  let days = (day ?? 1) - 1 + (h + min / 60) / 24;
  for (let m = 1; m < (month ?? 1); m++) days += daysIn(whole, m);
  return { at: whole + days / (leap(whole) ? 366 : 365), year, month, day, time, ...(circa && { circa: true }) };
}

/** Reads "1947", "1969-07-20 20:17", "-44", "44 BCE", "20 July 1969" or "66 million years ago". Null when it is none of these. */
export function readWhen(text: string): When | null {
  const raw = text.trim().replace(/−/g, "-");
  const approx = /^(?:circa|c\.?|ca\.?|about|around|~)\s*/i.exec(raw);
  const circa = !!approx;
  const s = approx ? raw.slice(approx[0].length) : raw;
  const iso = /^(-?\d+)(?:-(\d{1,2})(?:-(\d{1,2})(?:[T ]+(\d{1,2}:\d{2})(?::\d{2}(?:\.\d+)?)?(?:Z|[+-](?:[01]\d|2[0-3]):?[0-5]\d)?)?)?)?$/i.exec(s);
  if (iso) return when(Number(iso[1]), iso[2] ? Number(iso[2]) : undefined, iso[3] ? Number(iso[3]) : undefined, iso[4], circa);
  const ago = /^([\d.,]+)\s*(thousand|million|billion)?\s*years? ago$/i.exec(s);
  if (ago) {
    const years = Number(ago[1].replace(/,/g, "")) * (BIG[ago[2]?.toLowerCase()] ?? 1);
    if (!Number.isFinite(years)) return null;
    const year = NOW - years;
    const w = when(year >= 0.5 ? Math.round(year) : Math.round(year - 1), undefined, undefined, undefined, circa);
    return w && { ...w, ago: years };   // said back as it was written
  }
  const era = /^([\d,]+)\s*(bce?|b\.c\.(?:e\.)?|ce|ad|a\.d\.|s)$/i.exec(s);
  if (era) return when(Number(era[1].replace(/,/g, "")) * (/^b/i.test(era[2]) ? -1 : 1), undefined, undefined, undefined, circa);
  const preEra = /^(ad|a\.d\.|ce)\s+([\d,]+)$/i.exec(s);
  if (preEra) return when(Number(preEra[2].replace(/,/g, "")), undefined, undefined, undefined, circa);
  const named = /^(?:(\d{1,2})\s+)?([a-z]{3,9})\.?(?:\s+(\d{1,2}))?,?\s+(?:(ad|a\.d\.|ce)\s+)?(\d{1,6})(?:\s*(bce?|b\.c\.(?:e\.)?|ce|ad|a\.d\.))?$/i.exec(s);
  if (!named || (named[1] && named[3]) || (named[4] && named[6])) return null;
  const month = matchMonth(named[2]);
  const sign = named[6] && /^b/i.test(named[6]) ? -1 : 1;
  return month ? when(Number(named[5]) * sign, month, Number(named[1] ?? named[3]) || undefined, undefined, circa) : null;
}

const round = (n: number) => new Intl.NumberFormat(undefined, { maximumSignificantDigits: 3 }).format(n);
const agoText = (ago: number) => {
  const [size, word] = ago >= 1e9 ? [1e9, " billion"] : ago >= 1e6 ? [1e6, " million"] : [1, ""];
  return `${round(ago / size)}${word} years ago`;
};
/** The year as it is said: "1947", "44 BCE", "66 million years ago". */
export function yearText(year: number): string {
  if (!year) return "1 BCE";
  if (year >= 100) return String(year);
  if (year > 0) return `${year} CE`;
  if (year >= -FAR) return `${year > -10_000 ? -year : (-year).toLocaleString()} BCE`;
  return agoText(NOW - (year + 1));
}

/** `plain` leaves out what every date on the line has in common. */
export function whenText(w: When, plain?: "year" | "day"): string {
  if (w.ago !== undefined) return agoText(w.ago);
  if (plain === "day" && w.time) return w.time;
  const date = [w.day, w.month && MONTHS[w.month - 1], plain === "year" && w.month ? undefined : yearText(w.year)].filter((x) => x !== undefined).join(" ");
  return w.time ? `${date}, ${w.time}` : date;
}

export interface Tick { at: number; text: string }
const niceStep = (span: number, most: number) => {
  const size = 10 ** Math.floor(Math.log10(span / most));
  return [1, 2, 5, 10].find((t) => (t * size) * most >= span)! * size;
};
const HOUR = 1 / (365 * 24);

/** Round moments between two others, at most `most` of them, in the unit that suits the span. */
export function ticksFor(from: number, to: number, most: number): Tick[] {
  const span = to - from;
  const out: Tick[] = [];
  if (from > -10_000 && to < 10_000 && span < 3) {
    const start = new Date(Date.UTC(Math.floor(from), 0, 1));
    start.setUTCFullYear(Math.floor(from));
    const add = (minutes: number, months: number) => {
      const at = new Date(start);
      const seen = () => {
        const y = at.getUTCFullYear();
        return when(y <= 0 ? y - 1 : y, at.getUTCMonth() + 1, at.getUTCDate(), `${at.getUTCHours()}:${at.getUTCMinutes()}`)!;
      };
      if (minutes) at.setUTCMinutes(Math.floor(((from - Math.floor(from)) * (leap(Math.floor(from)) ? 366 : 365) * 24 * 60) / minutes) * minutes);
      for (let w = seen(); w.at <= to + 1e-9; w = seen()) {
        if (w.at >= from - 1e-9) {
          const first = !out.length;   // the only one that says which year or day this is
          const clock = `${at.getUTCHours()}:${String(at.getUTCMinutes()).padStart(2, "0")}`;
          const day = `${w.day} ${MONTHS[w.month! - 1]}`;
          const yText = yearText(w.year);
          const text = months ? (w.month === 1 ? yText : MONTHS[w.month! - 1]) : minutes < 1440 && clock !== "0:00" ? clock : day;
          out.push({ at: w.at, text: !first || text === yText ? text : text === clock ? `${clock}, ${day} ${yText}` : `${text} ${yText}` });
        }
        if (months) at.setUTCMonth(at.getUTCMonth() + months); else at.setUTCMinutes(at.getUTCMinutes() + minutes);
      }
      return out;
    };
    const hours = span / HOUR;
    for (const m of [1, 5, 10, 30, 60, 180, 360, 720, 1440, 2880, 7200, 14400]) if ((hours * 60) / m <= most) return add(m, 0);
    for (const m of [1, 2, 3, 6]) if ((span * 12) / m <= most) return add(0, m);
  }
  const step = Math.max(1, niceStep(span, most));
  for (let y = Math.floor((from - 1) / step) * step; y <= to; y += step) {
    if (step === 1 && y === 0) continue;
    out.push({ at: y <= 0 ? y + 1 : y, text: yearText(y || 1) });
  }
  return out.filter((t) => t.at >= from && t.at <= to);
}
