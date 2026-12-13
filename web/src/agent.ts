import type { AgentTool } from "voice-agent";
import { sizeOf, type Attached } from "./attach.ts";
import { CHANGES, type Change } from "./edit-spec.ts";
import { COMPONENT_META } from "./icons.tsx";
import type { KindHint } from "./text-client.ts";

/** The kit cuts questions at 1,200 characters, so longer text goes straight to the visual writer. */
export const AGENT_MAX_CHARS = 1200;
const SPEC_CHARS = 1200;
/** The kit cuts the page's context at 6,000 characters. */
const CONTEXT_CHARS = 5600;
const FILE_CHARS = 1800;

export interface Picked { id: string; component: string }
/** Where the facts in a visual come from. "sample" is demo mode. */
export type Origin = "user" | "memory" | "both" | "estimate" | "sample";
const ORIGINS: Origin[] = ["user", "memory", "both", "estimate"];
export interface DrawRequest { text: string; kind: KindHint; data?: string; origin: Origin; assumed?: string; withFile?: boolean }
/** Starts a visual, or a new version of the one called `replaces`. Resolves once its type is known (null when none fits); it goes on streaming after that. */
export type Draw = (req: DrawRequest, replaces?: string) => Promise<Picked | null>;

export const SYSTEM_PROMPT = `You are the assistant inside Intelligent UI. You answer the user's questions and show a visual under your answer.
- When a chart, table, diagram, map, formula or small interactive tool would make the answer clearer, call show_visual. Users of this app always want that, even when they do not ask for it.
- Do not show a visual for small talk, or when words or a visual already on screen answer the question.
- The visual writer cannot see this conversation. Put every fact and number the visual needs in data. Use numbers the user gave or that are widely known, say so when they are approximate, and never make up the user's own figures.
- To change the visual on screen (its type, order, title, or which parts are shown or highlighted), call change_visual. It is instant and keeps the numbers exact. The user can undo it.
- For a change that change_visual cannot make, such as new numbers or a redrawn diagram, call show_visual with replaces set to the id of that visual and everything the new version needs. Leave replaces out when the user asks about something new.
- When the user picked parts of a visual, words like "this", "these" and "it" mean those parts.
- When a question could mean clearly different things and the answer would change, or it needs numbers only the user has, call ask_user instead of guessing. Never ask when a sensible assumption will do: make it, and say it in assumed.
- When the user attached a file, you see only its start. Set use_file to true for any visual made from it: the app then gives the visual writer the whole file, so do not copy its rows into data. Say nothing about rows you cannot see.
- Do not repeat in words what the visual shows. Say what matters about it, in one or two short sentences. They are set large above the visual.
- <page_context> lists this conversation's visuals with their ids and data, what the user picked, and which visual they are looking at. Use it for questions about them and for follow-ups.`;

const KINDS: KindHint[] = ["bar_chart", "line_chart", "table", "diagram", "map", "math", "widget", "auto"];

interface ShowArgs extends Record<string, unknown> { intent: string; kind: KindHint; data: string; origin: Origin; replaces?: string; assumed?: string; use_file?: boolean }
type ShowResult = { shown: true; id: string; visual: string; note: string } | { shown: false; reason: string };

const named = (component: string) => (COMPONENT_META[component]?.label ?? "Visual").toLowerCase();

export function showVisualTool(draw: Draw): AgentTool<ShowArgs, ShowResult> {
  return {
    name: "show_visual",
    description: "Shows one visual on the user's screen under your answer, or redraws one that is there.",
    parameters: {
      type: "object",
      properties: {
        intent: { type: "string", description: "What the visual should show, in one sentence, in the user's language." },
        kind: {
          type: "string", enum: KINDS,
          description: "bar_chart: values by category. line_chart: values over time. table: comparisons and lists. "
            + "diagram: steps, flows, structures. map: places. math: formulas. "
            + "widget: something to interact with, such as a calculator. auto: let the app choose.",
        },
        data: { type: "string", description: "Every fact and number the visual needs, as plain text. Empty only when intent already says it all." },
        origin: {
          type: "string", enum: ORIGINS,
          description: "Where the facts in data come from, shown to the user. user: the user gave them. memory: you know them. both: some of each. estimate: your own guess.",
        },
        replaces: { type: "string", description: "Only when redrawing a visual on screen: its id. The old version can be brought back." },
        assumed: { type: "string", description: "Only when you had to assume something that changes the result: what, in a few words, in the user's language. Example: 20 years at 8.5% interest." },
        use_file: { type: "boolean", description: "Only when a file is attached: true when the visual is made from it." },
      },
      required: ["intent", "kind", "data", "origin"],
    },
    running: () => "Choosing a visual",
    label: (_args, r) => (r.shown ? `Showing a ${named(r.visual)}` : "No visual fits this"),
    run: async ({ intent, kind, data, origin, replaces, assumed, use_file }) => {
      if (!intent.trim()) throw new Error("intent is empty");
      if (!KINDS.includes(kind)) throw new Error(`kind must be one of ${KINDS.join(", ")}`);
      if (!ORIGINS.includes(origin)) throw new Error(`origin must be one of ${ORIGINS.join(", ")}`);
      const picked = await draw({ text: intent, kind, data, origin, ...(assumed?.trim() && { assumed: assumed.trim() }), ...(use_file && { withFile: true }) }, replaces?.trim() || undefined);
      return picked
        ? { shown: true, id: picked.id, visual: picked.component, note: "It is being drawn now and appears in a few seconds." }
        : { shown: false, reason: "no visual fits this" };
    },
  };
}

interface ChangeArgs extends Record<string, unknown> { id: string; change: Change | "undo"; names?: string[]; title?: string }
interface ChangeResult { changed: string; now: string }
export type MakeChange = (id: string, kind: Change | "undo", names: string[], title: string) => { what: string; spec: unknown };

export function changeVisualTool(make: MakeChange): AgentTool<ChangeArgs, ChangeResult> {
  const kinds = [...CHANGES, "undo"];
  return {
    name: "change_visual",
    description: "Changes a chart, table or map that is on screen, at once and without redrawing it. The numbers stay exact.",
    parameters: {
      type: "object",
      properties: {
        id: { type: "string", description: "The visual's id, from page_context." },
        change: {
          type: "string", enum: kinds,
          description: "as_bars, as_lines, as_table: show the same numbers another way. only: keep just the named parts. leave_out: take the named parts away. "
            + "highlight: make the named parts stand out. largest_first, smallest_first: sort. rename: new title. no_highlight: take highlights off. undo: go back one version.",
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
  id: string; component?: string; spec: unknown; prompt: string; streaming: boolean; stale: boolean; failed?: string; viewing?: boolean; picked?: string[];
}

function contents(spec: unknown): string {
  if (spec === undefined) return "";
  const { html, ...rest } = spec as { html?: string };
  const text = JSON.stringify(rest);
  return text.length > SPEC_CHARS ? `${text.slice(0, SPEC_CHARS)}…(cut)` : text;
}

export interface Said { question: string; text: string }
const quoted = ({ question, text }: Said, most: number) => `The user asked: "${question.slice(0, most)}" The answer was: "${text.slice(0, most)}"`;

/** What the agent is told with each question. `items` is newest first. `open` is an earlier answer the user went back to; `before` is what was said before this page was opened. */
export function screenContext(items: OnScreen[], open?: Said, before: Said[] = [], file?: Attached): string {
  const lines: string[] = [];
  for (const it of items) if (it.picked?.length) lines.push(`The user picked these parts of visual ${it.id} and their question is about them: ${it.picked.join("; ")}`);
  if (file) lines.push(`The user attached the file "${file.name}" (${sizeOf(file)}). It starts with:\n${file.text.slice(0, FILE_CHARS)}${file.text.length > FILE_CHARS ? "\n…(the visual writer gets the rest)" : ""}`);
  if (open) lines.push(`The user has an earlier answer open and may mean it. ${quoted(open, 600)}`);
  if (before.length) lines.push("Earlier in this conversation:", ...before.map((b) => `- ${quoted(b, 200)}`));
  lines.push(items.length ? "Visuals, the ones on screen first, then newest first:" : "No visuals are on screen.");
  let size = lines.join("\n").length;
  for (const it of [...items].sort((a, b) => Number(!!b.viewing) - Number(!!a.viewing))) {
    const state = it.failed ? `failed: ${it.failed}` : it.streaming ? "still being drawn" : "finished";
    const line = `- ${named(it.component ?? "")} ${it.id} (${state}${it.viewing ? ", the user is looking at it" : ""}), asked for as "${it.prompt.slice(0, 200)}" ${contents(it.spec)}`.trimEnd();
    size += line.length + 1;
    if (size > CONTEXT_CHARS) { lines.push("- (older ones left out)"); break; }
    lines.push(line);
  }
  return lines.join("\n");
}
