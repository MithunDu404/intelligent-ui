import type { AgentTool } from "voice-agent";
import { sizeOf, type Attached } from "./attach.ts";
import { CHANGES, type Change } from "./edit-spec.ts";
import { COMPONENT_META } from "./icons.tsx";
import { asText, fromRows, LOOKS, ROW_GUIDE, rowsIn } from "./rows.ts";
import type { AnySpec } from "./spec-text.ts";
import type { KindHint } from "./text-client.ts";

/** Longer text goes along as a file, for the visual writer. With apps connected the agent itself needs all of it. */
export const AGENT_MAX_CHARS = 1200;
export const APPS_MAX_CHARS = 4000;
/** How much of each visual the agent is shown. */
export const SPEC_CHARS = 1200;
const CONTEXT_CHARS = 5600;
const FILE_CHARS = 1800;
/** How much of a file an app's channel reads: it may have to enter every row of it. */
export const APP_FILE_CHARS = 24_000;
/** What the kit may send: what is asked, what the page tells with it, a tool's answer, and how many tools run at once. */
export const LIMITS = { input: APPS_MAX_CHARS, context: 40_000, result: 21_000, calls: 12 };

export interface Picked { id: string; component: string }
/** Where the facts in a visual come from. "sample" is demo mode. */
export type Origin = "user" | "memory" | "both" | "estimate" | "apps" | "sample";
const ORIGINS: Origin[] = ["user", "memory", "both", "estimate", "apps"];
export interface DrawRequest { text: string; kind: KindHint; data?: string; origin: Origin; assumed?: string; withFile?: boolean; simple?: boolean }
/** What the agent wrote itself. `spec` is the finished visual, when it didn't leave that to the visual writer. */
export interface Made { call?: string; spec?: AnySpec }
/** Starts a visual, or a new version of the one called `replaces`. Resolves once its type is known (null when none fits); it goes on streaming after that. */
export type Draw = (req: DrawRequest, replaces: string | undefined, made: Made) => Promise<Picked | null>;

export const SYSTEM_PROMPT = `You are Intelligent UI, a chatbot that answers in words, with a visual, or with both. Pick what answers this message best.

Words alone:
- Why, how and what-does-it-mean questions, opinions, advice, writing, code (in a fenced block with its language), small talk, and anything a sentence or two settles.
- Questions a visual already in the conversation answers.
- Say as much as the question needs: one line for a simple fact, a full explanation with short paragraphs or a list when that helps. Markdown works, apart from tables: use show_visual for those.

Words and a visual:
- Figures to compare, change over time, shares of a whole, routes and places, steps, structures, what happened when, how a thing looks, moves or works, a function or a shape in maths, or a comparison of several things, where you also have something to say about it.
- Write what matters most in a sentence or two, call show_visual, and afterwards add only what is left to say: reasons, a caveat, what to do. Never repeat in words what the visual shows, and never announce it ("here is a chart").

A visual alone:
- The user asked for a thing: a chart of their numbers, a calculator, a map, a table, a diagram, a drawing, a graph, a formula. Call show_visual with alone set to true and write nothing.

When unsure between words and a visual, ask yourself whether the user would miss the visual. If not, use words.

Making and changing visuals:
- A visual you give no rows for is made by a visual writer that cannot see this conversation: put every fact and number it needs in data.
- Use numbers the user gave or that are widely known, say so when they are approximate, and never make up the user's own figures.
- To change a visual in the conversation (its type, order, title, or which parts are shown or highlighted), call change_visual. It is instant and keeps the numbers exact. The user can undo it.
- For a change that change_visual cannot make, such as new numbers or a redrawn diagram, call show_visual with replaces set to the id of that visual and everything the new version needs. Leave replaces out when the user asks about something new.
- A changed visual moves down to your new reply by itself.
- When the user picked parts of a visual, words like "this", "these" and "it" mean those parts. Otherwise they mean the visual the user is looking at.
- When a question could mean clearly different things and the answer would change, or it needs numbers only the user has, call ask_user instead of guessing. Never ask when a sensible assumption will do: make it, and say it in assumed.
- When the user attached a file, you see only its start. Set use_file to true for any visual made from it: the app then gives the visual writer the whole file, so do not copy its rows. Say nothing about rows you cannot see.
- <page_context> lists this conversation's visuals with their ids and data, what the user picked, and which visual they are looking at. Use it for questions about them and for follow-ups.`;

const EARLIER_CHARS = 12_000;
const EARLIER_ANSWER = 1500;
interface SaidStep { what: string; state: string; got?: string }
export interface Said { question: string; text: string; did?: SaidStep[]; work?: { channel: string; did: SaidStep[]; said?: string }[]; error?: string }
const STEP_SAID: Record<string, string> = { done: "Done", failed: "Failed", dropped: "Not done", waiting: "Not done" };
/** What was done in apps for an earlier question, so a reopened chat knows it too. */
function stepsOf({ did, work }: Said): string {
  const steps = [...(did ?? []), ...(work ?? []).flatMap((w) => w.did)].filter((d) => STEP_SAID[d.state]).map((d) => `${STEP_SAID[d.state]}: ${d.what}${d.got ? `, and the app answered: ${d.got}` : ""}`);
  return steps.length ? `\n(${steps.join("; ")})` : "";
}
/** The instructions, with what is known of apps and channels, and what was said before this page was opened. The kit only remembers what was asked since. */
export function systemFor(before: Said[], ...known: string[]): string {
  const lines: string[] = [];
  let size = 0;
  for (const said of [...before].reverse()) {
    const answer = [said.text, ...(said.work ?? []).flatMap((w) => w.said ?? [])].filter(Boolean).join("\n");
    const line = `User: ${said.question}${stepsOf(said)}\nYou: ${answer.slice(0, EARLIER_ANSWER) || (said.error ? "(this reply broke off)" : said.did || said.work ? "(no words)" : "(a visual, no words)")}`;
    size += line.length;
    if (size > EARLIER_CHARS) { lines.unshift("(earlier messages left out)"); break; }
    lines.unshift(line);
  }
  const acted = before.some((b) => b.did || b.work) ? " (in the apps, only what stands in brackets was really done)" : "";
  return [SYSTEM_PROMPT, ...known, lines.length && `What was said earlier in this conversation${acted}:\n${lines.join("\n\n")}`].filter(Boolean).join("\n\n");
}

/** Every kind of visual, with when to use it. The server has the same list for when the app chooses (CLASSIFY_SYSTEM in spec_writer.py). */
export const KINDS: Record<Exclude<KindHint, "chart">, string> = {
  bar_chart: "one value for each category",
  line_chart: "values over time, or several series: as lines, areas, side-by-side bars or stacked bars (say which in intent)",
  pie_chart: "parts of one whole",
  scatter_chart: "how two measures of the same things go together; a third can be the size",
  heatmap: "a value for each pair, such as day and hour",
  radar_chart: "one to four things scored on three or more qualities",
  gauge: "one value against a limit or a goal",
  funnel: "how many are left after each step",
  sankey: "amounts flowing from some places to others, such as a budget",
  treemap: "parts within parts, by size",
  box_plot: "how values are spread within groups",
  candlestick: "open, high, low and close prices",
  table: "comparisons and lists",
  diagram: "steps, flows, structures, states, class and database designs, schedules, mind maps, git branches, 2 by 2 matrices",
  map: "places, areas, flights, and real road routes between places (name the places in data)",
  timeline: "what happened when: history, a project, a life, a day, or millions of years",
  plot: "the graph of a function or equation, with sliders for what can change in it",
  geometry: "a figure of points, lines, triangles and circles that the user can drag",
  drawing: "what something looks like and what its parts are called, such as a cell, an engine or the eye",
  animation: "how something moves or works, step by step",
  photos: "real photos of a real thing, place, animal or public figure, or several to compare. The app finds free ones by name; never say what is in them beyond what you know",
  video: "a real video, for what is best seen moving or done by hand. The app finds one",
  sound: "what something sounds like (the app finds a recording), or notes, chords and tones that the page plays itself",
  network: "who or what is linked to whom, when it is no flow of steps: people, characters, food webs, what depends on what",
  scene3d: "something to turn around in 3D: solids, orbits, vectors, surfaces z = f(x, y)",
  globe: "the whole Earth, to turn: long flights and voyages, places far apart, countries coloured by a number",
  molecule: "the structure of a chemical, a protein or DNA. The app finds it by its name, so never describe atoms or bonds yourself",
  score: "sheet music the user can play: a scale, a chord progression, or a tune old enough to be free",
  math: "a formula",
  code: "code, only while talking aloud or to explain single lines; otherwise code belongs in your words",
  widget: "something to interact with, such as a calculator",
  auto: "let the app choose",
};

interface ShowArgs extends Record<string, unknown> { intent: string; kind: KindHint; data?: string; title?: string; unit?: string; look?: string; columns?: string[]; rows?: string[][]; origin: Origin; replaces?: string; assumed?: string; use_file?: boolean; alone?: boolean; simple?: boolean }
type ShowResult = { shown: true; id: string; visual: string; note: string } | { shown: false; reason: string };

const named = (component: string) => (COMPONENT_META[component]?.label ?? "Visual").toLowerCase().replace("3d", "3D");

/** `ownRows`: the agent writes the rows of charts, tables and timelines itself, instead of leaving them to the visual writer. */
export function showVisualTool(draw: Draw, ownRows = true): AgentTool<ShowArgs, ShowResult> {
  return {
    name: "show_visual",
    description: "Shows one visual in your reply, after the words you have written so far, or redraws one that is in the conversation."
      + (ownRows ? " Charts, tables and timelines appear at once when you fill columns and rows yourself, so always do, and leave data out." : ""),
    parameters: {
      type: "object",
      properties: {
        kind: {
          type: "string", enum: Object.keys(KINDS),
          description: Object.entries(KINDS).map(([kind, when]) => `${kind}: ${when}.`).join(" "),
        },
        intent: { type: "string", description: "What the visual should show, in one sentence, in the user's language." },
        origin: {
          type: "string", enum: ORIGINS,
          description: "Where the facts come from, shown to the user. user: the user gave them. memory: you know them. both: some of each. estimate: your own guess. apps: a connected app gave them.",
        },
        replaces: { type: "string", description: "Only when redrawing a visual on screen: its id. The old version can be brought back." },
        assumed: { type: "string", description: "Only when you had to assume something that changes the result: what, in a few words, in the user's language. Example: 20 years at 8.5% interest." },
        alone: { type: "boolean", description: "true when this visual is the whole answer and words would add nothing." },
        simple: { type: "boolean", description: "Only for scene3d. true when a few separate solids are enough: planets, vectors, basic shapes, a surface. false when parts must join into a real thing: a bridge, a building, a machine, an organ." },
        use_file: { type: "boolean", description: `Only when a file is attached: true when the visual is made from it.${ownRows ? " Then leave out columns and rows." : ""}` },
        data: { type: "string", description: `${ownRows ? "Only for a kind that takes no rows: every" : "Every"} fact and number the visual needs, as plain text. Leave it out when intent already says it all.` },
        ...(ownRows && {
          title: { type: "string", description: "With rows: a short title, in the user's language." },
          unit: { type: "string", description: "With rows: what the numbers count, such as %, ₹ or km. Never part of a name or a cell." },
          look: { type: "string", enum: LOOKS, description: "Only for line_chart. lines for change over time, area when the amount itself matters, stacked_area when the series add up to a whole, bars for several series side by side in each category, stacked_bars when they add up." },
          columns: { type: "array", items: { type: "string" }, description: `The column headings. ${Object.entries(ROW_GUIDE).map(([kind, what]) => `${kind}: ${what}.`).join(" ")} Other kinds take no rows.` },
          rows: { type: "array", items: { type: "array", items: { type: "string" } }, description: "The cells of each row, in the order of columns. An empty string where there is nothing. Numbers are plain digits. Write title, unit and columns before the rows: the visual grows on the page while you write them." },
        }),
      },
      required: ["kind", "intent", "origin"],
    },
    running: () => "Choosing a visual",
    label: (_args, r) => (r.shown ? `Showing a ${named(r.visual)}` : "No visual fits this"),
    last: ({ alone }, r, { spoken }) => !!alone && r.shown && !spoken,
    run: async (args, { spoken, callId }) => {
      const { intent, kind, data, origin, replaces, assumed, use_file, alone, simple } = args;
      if (!intent.trim()) throw new Error("intent is empty");
      if (!(kind in KINDS)) throw new Error(`kind must be one of ${Object.keys(KINDS).join(", ")}`);
      if (!ORIGINS.includes(origin)) throw new Error(`origin must be one of ${ORIGINS.join(", ")}`);
      const rows = use_file ? null : rowsIn(args);
      const facts = [data?.trim(), rows && asText(rows)].filter(Boolean).join("\n\n");
      const spec = ownRows && rows && fromRows(kind, { ...rows, title: rows.title || intent });
      const picked = await draw({ text: intent, kind, data: facts, origin, ...(assumed?.trim() && { assumed: assumed.trim() }), ...(use_file && { withFile: true }), ...(simple && { simple }) },
        replaces?.trim() || undefined, { ...(callId && { call: callId }), ...(spec && { spec }) });
      return picked
        ? { shown: true, id: picked.id, visual: picked.component, note: spoken ? "It is being drawn now. Say one short line about it." : alone ? "It is the whole answer. Reply with nothing." : spec ? "It is on the page now." : "It is being drawn now and appears in a few seconds." }
        : { shown: false, reason: "no visual fits this" };
    },
  };
}

interface ChangeArgs extends Record<string, unknown> { id: string; change: Change | "undo"; names?: string[]; title?: string }
interface ChangeResult { changed: string; now: string }
type MakeChange = (id: string, kind: Change | "undo", names: string[], title: string) => { what: string; spec: unknown };

export function changeVisualTool(make: MakeChange): AgentTool<ChangeArgs, ChangeResult> {
  const kinds = [...CHANGES, "undo"];
  return {
    name: "change_visual",
    description: "Changes a chart, timeline, table, map, globe or network in the conversation, at once and without redrawing it. The numbers stay exact.",
    parameters: {
      type: "object",
      properties: {
        id: { type: "string", description: "The visual's id, from page_context." },
        change: {
          type: "string", enum: kinds,
          description: "as_bars, as_lines, as_area, as_stacked, as_pie, as_table: show the same numbers another way. only: keep just the named parts. leave_out: take the named parts away. "
            + "highlight: make the named parts stand out. largest_first, smallest_first: sort. rename: new title, for any visual. no_highlight: take highlights off. undo: go back one version.",
        },
        names: {
          type: "array", items: { type: "string" },
          description: "For only, leave_out and highlight: labels exactly as they are in the data (bars, lines, dates, first cells of rows, column headings or places). For a table's sort or as_bars: the column heading.",
        },
        title: { type: "string", description: "For rename: the new title." },
      },
      required: ["id", "change"],
    },
    running: () => "Changing the visual",
    label: (_args, r) => r.changed,
    reply: (_args, r, lang) => (lang === "en" ? `${r.changed}.` : undefined),
    run: ({ id, change, names, title }) => {
      if (!kinds.includes(change)) throw new Error(`change must be one of ${kinds.join(", ")}`);
      const { what, spec } = make(id, change, (names ?? []).map(String), title ?? "");
      return { changed: what, now: contents(spec) };
    },
  };
}

interface AskArgs extends Record<string, unknown> { question: string; options: string[] }

/** `aloud` is true while the user is talking: then the answers are spoken too, since they may not be looking. */
export function askUserTool(offer: (options: string[]) => void, aloud: () => boolean = () => false): AgentTool<AskArgs, string> {
  return {
    name: "ask_user",
    description: "Asks the user one short question and shows two or three answers they can click. Use it instead of an answer, then stop.",
    parameters: {
      type: "object",
      properties: {
        question: { type: "string", description: "One short question, in the user's language." },
        options: { type: "array", items: { type: "string" }, description: "Two or three short answers, each written as the user would say it. The user can also type their own." },
      },
      required: ["question", "options"],
    },
    running: () => "Thinking",
    label: () => "Asked you a question",
    reply: ({ question, options }, _r, lang) => (aloud() ? `${question} ${options.join(lang === "hi" ? ", या " : ", or ")}?` : question),
    run: ({ question, options }) => {
      const clean = options.map((o) => String(o).trim()).filter(Boolean);
      if (!question.trim() || clean.length < 2 || clean.length > 3) throw new Error("Give one question and two or three options.");
      offer(clean);
      return "The question and its answers are on screen. Say nothing more and wait for the user.";
    },
  };
}

export interface OnScreen {
  id: string; component?: string; spec: unknown; prompt: string; streaming: boolean; failed?: string; viewing?: boolean; picked?: string[];
}

interface Looked { line?: unknown; files?: unknown[]; problem?: unknown; parts?: unknown[]; formula?: unknown; weight?: unknown; structure?: unknown }
/** What was found, without what is too long to send (a road, the atoms) and without what strangers wrote (titles, names). */
function told(found: Looked): object {
  if (found.files) return { found: found.files.map(Boolean), problem: found.problem };
  if (found.parts) return { found: !found.problem, problem: found.problem, formula: typeof found.formula === "string" && /^[\w+().·[\]-]{1,60}$/.test(found.formula) ? found.formula : null, weight: found.weight, structure: found.structure, parts: (found.parts as { name: string }[]).map((p) => p.name).filter((n) => /^[\w ()-]{1,24}$/.test(n)).slice(0, 30) };
  return { ...found, line: undefined };
}
function contents(spec: unknown): string {
  if (!spec) return "";
  const { html, found, ...rest } = spec as { html?: string; found?: Looked };
  const parts = (rest as { parts?: { svg?: string }[] }).parts;
  if (parts) Object.assign(rest, { parts: parts.map(({ svg: _, ...part }) => part) });   // nor is the drawing of use to it
  const { solids, places, countries } = rest as { solids?: Record<string, unknown>[]; places?: Record<string, unknown>[]; countries?: Record<string, unknown>[] };
  if (solids) Object.assign(rest, { solids: solids.map(({ name, note, kind }) => ({ name, note, kind })) });
  if (places && countries) Object.assign(rest, { places: places.map(({ name, value }) => ({ name, value })), countries: countries.map(({ name, value }) => ({ name, value })) });   // a globe: where they are, it knows
  if (found) Object.assign(rest, { found: told(found) });
  const text = JSON.stringify(rest);
  return text.length > SPEC_CHARS ? `${text.slice(0, SPEC_CHARS)}…(cut)` : text;
}

/** What the agent is told with each question. `items` is newest first. */
export function screenContext(items: OnScreen[], file?: Attached, most = FILE_CHARS): string {
  const lines: string[] = [];
  for (const it of items) if (it.picked?.length) lines.push(`The user picked these parts of visual ${it.id} and their question is about them: ${it.picked.join("; ")}`);
  if (file) lines.push(`The user attached the file "${file.name}" (${sizeOf(file)}). It starts with:\n${file.text.slice(0, most)}${file.text.length > most ? "\n…(you can't see the rest: say so if it matters. The visual writer gets all of it)" : ""}`);
  const room = CONTEXT_CHARS + Math.max(0, lines.join("\n").length - FILE_CHARS);
  lines.push(items.length ? "Visuals in this conversation, the ones the user is looking at first, then newest first:" : "There are no visuals in this conversation yet.");
  let size = lines.join("\n").length;
  for (const it of [...items].sort((a, b) => Number(!!b.viewing) - Number(!!a.viewing))) {
    const state = it.failed ? `failed: ${it.failed}` : it.streaming ? "still being drawn" : "finished";
    const line = `- ${named(it.component ?? "")} ${it.id} (${state}${it.viewing ? ", the user is looking at it" : ""}), asked for as "${it.prompt.slice(0, 200)}" ${contents(it.spec)}`.trimEnd();
    size += line.length + 1;
    if (size > room) { lines.push("- (older ones left out)"); break; }
    lines.push(line);
  }
  return lines.join("\n");
}
