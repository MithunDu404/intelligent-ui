import { partsOf } from "./edit-spec.ts";
import { cellName, countedColumns, globeNames, isChart, isGridded, placesOf, sidesOf } from "./kinds.ts";
import { chartAsTable, copyText, type AnySpec } from "./spec-text.ts";

const SCALES: [RegExp, number][] = [
  [/^(k|thousand|हज़ार|हजार)$/i, 1e3], [/^(l|lakhs?|lacs?|लाख)$/i, 1e5], [/^(m|mn|million)$/i, 1e6],
  [/^(cr|crores?|करोड़|करोड)$/i, 1e7], [/^(b|bn|billion)$/i, 1e9], [/^(t|tn|trillion)$/i, 1e12],
];
/** A minus counts only right before the number and after a gap, so "10-20" and "Jul - 120" have none. */
const NUMBER = /((?<![\d\p{L}%)])[-−](?:rs\.?\s?|[₹$€£])?)?(\d+(?:,\d+)*(?:\.\d+)?|\.\d+)\s*([a-z\u0900-\u097f]+)?/giu;
const GROUPED = /^\d{1,3}(,\d{2,3})*,\d{3}(\.\d+)?$/;

const ONES = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" ");
const TENS = "- - twenty thirty forty fifty sixty seventy eighty ninety".split(" ");
const SPOKEN = new RegExp(`\\b(?:${[...ONES, ...TENS.slice(2)].join("|")})(?:(?:[\\s-]+and)?[\\s-]+(?:${[...ONES, ...TENS.slice(2), "hundred"].join("|")}))*\\b`, "gi");

/** "three hundred and twenty" as "320". Words that don't make one number, as in "ten twenty", stay apart. */
function digits(words: string): string {
  const out: number[] = [];
  let room = 0;   // what still fits after the last word: 100 after "hundred", 10 after "thirty"
  for (const w of words.toLowerCase().split(/[\s-]+/)) {
    if (w === "and") continue;
    if (w === "hundred") { out[out.length - 1] *= 100; room = 100; continue; }
    const tens = TENS.indexOf(w);
    const n = tens > 1 ? tens * 10 : ONES.indexOf(w);
    if (out.length && n < room) out[out.length - 1] += n; else out.push(n);
    room = tens > 1 ? 10 : 0;
  }
  return out.join(" ");
}

/** Each amount in a text, as written and worked out: "2 lakh" is [2, 200000]. */
function amountsIn(text: string): number[][] {
  const out: number[][] = [];
  const plain = text.replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x966));
  for (const [, minus, written, word] of plain.matchAll(NUMBER)) {
    const scale = (word && SCALES.find(([re]) => re.test(word))?.[1]) || 1;
    const sign = minus ? -1 : 1;
    for (const one of GROUPED.test(written) ? [written.replace(/,/g, "")] : written.split(",")) {
      const n = Number(one) * sign;
      out.push(scale > 1 ? [n, Number((n * scale).toPrecision(12))] : [n]);
    }
  }
  return out;
}

/** Every number in what someone wrote or said. "120,180,240" may be one number or three, so it counts as both. */
export function numbersIn(text: string): Set<number> {
  const plain = text.replace(SPOKEN, digits);
  const lists = [...plain.matchAll(/\d+(?:,\d+)+/g)].map(([m]) => m.split(",")).filter((p) => p.length > 2 || p[0].length === 3);
  return new Set([...amountsIn(plain).flat(), ...lists.flat().map(Number)]);
}

/** Whether two versions of a visual hold the same numbers, whatever their order or form. */
export function sameNumbers(a: AnySpec, b: AnySpec): boolean {
  const [x, y] = [a, b].map((s) => amountsIn(copyText(s)).map((n) => n.at(-1)!).sort((p, q) => p - q));
  return x.length === y.length && x.every((n, i) => n === y[i]);
}

/** `worked` counts the numbers the user never gave that are a total or an average of ones they did. */
export interface Checked { total: number; missing: Set<string>; worked: number }
export const cellKey = (row: number, column: number) => `${row},${column}`;

const DATE = /(\d{4})-\d{2}(?:-(\d{2}))?(?!\d)/g;   // its month may have been said as a word
const near = (a: number, b: number, slack: number) => Math.abs(a - b) <= Math.abs(b) * slack + 1e-9;

/** Which numbers in a chart or table the user never gave. Keys are cells of its table view. Null when there is nothing to compare. */
export function checkNumbers(spec: AnySpec, said: Set<number>): Checked | null {
  const table = spec.component === "table" ? spec : spec.component === "globe" ? { rows: [...spec.places, ...spec.countries].map((x) => [x.name, x.value === null ? "" : String(x.value)]) } : isChart(spec) ? chartAsTable(spec, String) : null;
  if (!table) return null;
  const counted = countedColumns(spec);
  const given = (n: number) => said.has(n) || (n < 0 && said.has(-n));   // "a loss of 8" is -8
  const cells: { i: number; j: number; n: number; ok: boolean }[] = [];
  table.rows.forEach((row, i) => row.forEach((cell, j) => {
    if (j === 0 || (counted && !counted[j])) return;
    const amounts = spec.component === "table" || Number.isNaN(Number(cell)) ? amountsIn(cell.replace(DATE, "$1 $2")) : cell ? [[Number(cell)]] : [];
    if (amounts.length) cells.push({ i, j, n: amounts[0].at(-1)!, ok: amounts.every((either) => either.some(given)) });
  }));
  const missing = new Set<string>();
  let worked = 0;
  for (const c of cells) {
    if (c.ok) continue;
    const sums = [cells.filter((x) => x.ok && x.j === c.j), cells.filter((x) => x.ok && x.i === c.i)].filter((g) => g.length > 1).map((g) => ({ sum: g.reduce((n, x) => n + x.n, 0), count: g.length }));
    if (sums.some(({ sum, count }) => near(c.n, sum, 0) || near(c.n, sum / count, 0.005))) worked++;
    else missing.add(cellKey(c.i, c.j));
  }
  return cells.length ? { total: cells.length, missing, worked } : null;
}

/** The same numbers as parts of a chart, by name. */
export function doubtful(spec: AnySpec, missing: ReadonlySet<string>): string[] {
  if (spec.component === "globe") { const own = globeNames(spec); const all = [...own.places, ...own.countries]; return [...missing].map((key) => all[Number(key.split(",")[0])]); }
  if (!isChart(spec) || spec.component === "gauge") return [];
  const parts = partsOf(spec);
  const rows = chartAsTable(spec).rows;
  return [...new Set([...missing].map((key) => {
    const [i, j] = key.split(",").map(Number);
    if (isGridded(spec)) { const [down, across] = sidesOf(spec); return cellName(down[i], across[j - 1]); }
    if (spec.component === "sankey") return parts[placesOf(spec).length + i].name;
    return spec.component === "line_chart" && spec.series.length > 1 ? `${spec.series[j - 1].name}, ${rows[i][0]}` : parts[i].name;
  }))];
}
