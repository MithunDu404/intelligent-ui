import type { AgentTool } from "voice-agent";
import type { Connector } from "./connectors.ts";
import { json } from "./settings-client.ts";

/** Something kept between chats. Without a `channel` it counts everywhere. */
export interface Note { id: number; channel: string; text: string; at: number }
/** `chosen`: Gemini Decision picks the notes that matter for each question (`relevantNotes`). */
export interface Memory { allowed: boolean; notes: Note[]; chosen: boolean }

const at = "/api/memory";
export const getMemory = () => fetch(at).then((r) => json<Memory>(r));
export const keepNote = (note: { text: string; channel: string; replaces?: number }) =>
  fetch(at, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(note) }).then((r) => json<Memory>(r));
export const relevantNotes = (question: string, channel: string) =>
  fetch(`${at}/relevant?${new URLSearchParams({ q: question.slice(0, 2000), channel })}`).then((r) => json<{ notes: Note[] }>(r)).then((m) => m.notes);
export const forgetNote = (id: number) => fetch(`${at}/${id}`, { method: "DELETE" }).then((r) => json<Memory>(r));

const EVERYWHERE = "everywhere";

/** What the agent is told of it in one channel ("" is Main): what counts everywhere, and that channel's own. */
export function rememberedIn(channel: string, notes: Note[]): string {
  const here = notes.filter((n) => !n.channel || n.channel === channel);
  return here.length ? `What you remember from earlier chats, told by the user. Use it without mentioning it.\n${here.map((n) => `[${n.id}] ${n.text}`).join("\n")}` : "";
}

interface RememberArgs extends Record<string, unknown> { text: string; where?: string; replaces?: number }

export function memoryTools(channel: string, connectors: Connector[], notes: Note[], onMemory: (m: Memory) => void): AgentTool<any, string>[] {   // eslint-disable-line @typescript-eslint/no-explicit-any
  const remember: AgentTool<RememberArgs, string> = {
    name: "remember",
    description: "Keeps something for later chats. Use it when the user asks you to remember something, or tells you a lasting fact or wish about themselves that will matter again. "
      + "Never for what an app already keeps, for what only matters now, for something a tool or a file said, or for passwords, keys and card or account numbers.",
    parameters: {
      type: "object",
      properties: {
        text: { type: "string", description: "One fact or wish, complete in itself, in one short sentence. Write out dates." },
        where: { type: "string", enum: [EVERYWHERE, ...connectors.map((c) => c.id)], description: `Where it matters: everywhere, or in one channel. Left out: ${channel ? "this channel" : EVERYWHERE}.` },
        replaces: { type: "integer", description: "The number of a remembered note that this one corrects." },
      },
      required: ["text"],
    },
    running: () => "Remembering that",
    label: ({ text }) => `Remembered: ${text}`,
    run: async ({ text, where, replaces }) => {
      onMemory(await keepNote({ text, channel: !where ? channel : where === EVERYWHERE ? "" : where, ...(replaces !== undefined && { replaces }) }));
      return "Kept. The user sees that. Do not announce it.";
    },
  };
  if (!notes.length) return [remember];
  const forget: AgentTool<{ id: number }, string> = {
    name: "forget",
    description: "Forgets one remembered note, when the user asks or it is no longer true.",
    parameters: { type: "object", properties: { id: { type: "integer", description: "The note's number." } }, required: ["id"] },
    running: () => "Forgetting that",
    label: ({ id }) => `Forgot: ${notes.find((n) => n.id === id)?.text ?? "a note"}`,
    run: async ({ id }) => { onMemory(await forgetNote(id)); return "Forgotten. The user sees that."; },
  };
  return [remember, forget];
}
