import type { ToolDraft } from "voice-agent";
import { KINDS, type Origin } from "./agent.ts";
import type { Item } from "./entries.ts";
import { getReady } from "./registry.tsx";
import { fromRows, rowsIn, soFar } from "./rows.ts";
import type { KindHint } from "./text-client.ts";

const BEAT_MS = 100;   // a chart takes longer than this to move to its next form, so more often would only cost

interface Page {
  add: (item: Item) => void; show: (id: string, to: Partial<Item>) => void;
  /** The question being answered, and how much of its answer is written. */
  order: () => number; written: () => number;
}

/** Shows a visual while the agent is still writing the call for it: its outline once the kind is known, then each row as it comes. */
export class Sketches {
  private page: Page;
  private drawn = new Map<string, string>();   // the agent's call, and the visual it became
  private news = new Map<string, string>();
  private timer = 0;
  private last = -Infinity;
  constructor(page: Page) { this.page = page; }

  hear({ id, tool, args }: ToolDraft) {
    if (tool !== "show_visual" || !id) return;
    this.news.set(id, args);
    this.timer ||= window.setTimeout(() => {
      this.timer = 0;
      this.last = performance.now();
      const news = [...this.news];
      this.news.clear();
      for (const [call, json] of news) this.draw(call, soFar(json));
    }, Math.max(0, this.last + BEAT_MS - performance.now()));
  }

  private draw(call: string, args: Record<string, unknown>) {
    const kind = String(args.kind ?? "");
    if (!args.origin || kind === "auto" || !(kind in KINDS)) return;
    void getReady([kind]);
    if (args.replaces || args.use_file) return;
    const rows = rowsIn(args);
    const spec = (rows && fromRows(kind, rows, true)) ?? undefined;
    const id = this.drawn.get(call);
    if (id) { if (spec) this.page.show(id, { spec }); return; }
    const made = newId();
    this.drawn.set(call, made);
    this.page.add({ id: made, order: this.page.order(), after: this.page.written(), req: { text: String(args.intent ?? ""), kind: kind as KindHint, origin: args.origin as Origin }, component: kind, spec, streaming: true, stale: false });
  }

  /** The call is whole. Returns the visual that stands for it, if one does. */
  take(call: string | undefined): string | undefined {
    if (!call) return undefined;
    this.news.delete(call);
    const id = this.drawn.get(call);
    this.drawn.delete(call);
    return id;
  }

  /** The answer is over. Returns the visuals whose calls never came to anything. */
  left(): string[] {
    const ids = [...this.drawn.values()];
    this.drawn.clear(); this.news.clear();
    return ids;
  }
}

export const newId = () => `a${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
