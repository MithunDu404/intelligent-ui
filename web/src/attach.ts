import { formatNumber } from "./spec-text.ts";

/** Text that goes along with a question. `of` is how many lines it had, when not all of them fit. */
export interface Attached { name: string; text: string; lines: number; of?: number }

const MOST_CHARS = 16_000;   // the visual writer takes 20,000, and the question and the agent's notes need room too
const MOST_BYTES = 5_000_000;
/** Pasted text longer than this becomes a file, so the question stays readable. */
export const LONG_PASTE = 1000;
export const TEXT_FILE = /\.(csv|tsv|txt|md|json|log)$/i;

/** Keeps whole lines, as many as fit. */
export function attach(name: string, content: string): Attached {
  const all = content.trim().split(/\r?\n/);
  let size = 0;
  let lines = 0;
  while (lines < all.length && size + all[lines].length + 1 <= MOST_CHARS) size += all[lines++].length + 1;
  const text = lines ? all.slice(0, lines).join("\n") : all[0].slice(0, MOST_CHARS);
  return { name, text, lines: Math.max(1, lines), ...(Math.max(1, lines) < all.length && { of: all.length }) };
}

export async function readFile(file: File): Promise<Attached> {
  if (!file.type.startsWith("text/") && !TEXT_FILE.test(file.name)) throw new Error(`${file.name} isn't a text file. Try .csv or .txt.`);
  if (file.size > MOST_BYTES) throw new Error(`${file.name} is too big. The limit is 5 MB.`);
  const content = await file.text();
  if (!content.trim()) throw new Error(`${file.name} is empty.`);
  return attach(file.name, content);
}

export const sizeOf = ({ lines, of }: Attached) => (of ? `first ${formatNumber(lines)} of ${formatNumber(of)} lines` : `${formatNumber(lines)} line${lines === 1 ? "" : "s"}`);
