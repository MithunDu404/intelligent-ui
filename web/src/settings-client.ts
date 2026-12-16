/** Talks to /api/settings and /api/models, plus the pure helpers the settings page uses. */
import { ONLINE } from "./session.ts";
import { keepKey } from "./space.ts";

export type Role = "visuals" | "exact" | "interactive" | "drawing" | "complex" | "voice";
export type ChartsBy = "visuals" | "voice";
export type Thinking = "auto" | "off" | "low" | "medium" | "high";
export type Hearing = "deepgram" | "gemini";
export type Talking = "separate" | "live";
export interface LiveChoice { voice: string; language: "auto" | "en-IN" | "hi-IN"; thinking: "minimal" | "low" }
export interface Decide { visuals: boolean; memory: boolean; photos: boolean; drawings: boolean }
export type KeyName = "openrouter" | "deepgram" | "sarvam" | "youtube" | "gemini" | "wikimedia";
/** `source` is null when there is no key; online it is always "browser". `ends` is its last four characters, for this computer only. */
export interface KeyState { source: "settings" | "env" | "browser" | null; ends: string | null }
/** A role: nothing was chosen, so it uses the model of that one. */
export type Source = "settings" | "env" | "default" | Role;
export const FOLLOWS: Partial<Record<Role, Role>> = { exact: "visuals", interactive: "drawing", drawing: "complex", complex: "visuals" };

export interface RoleState { model: string; thinking: Thinking; source: Source }
export interface Pick {
  id: string; name: string; badge: string; roles: Role[]; best_for: Role[];
  price_in: number; price_out: number; why: string; thinking: Thinking;
}
export interface SettingsState {
  mode: "openrouter" | "demo";
  keys: Record<KeyName, KeyState>;
  roles: Record<Role, RoleState>;
  /** Whose model makes charts, tables and timelines. */
  charts: ChartsBy;
  hearing: Hearing;
  talking: Talking;
  live: LiveChoice;
  decide: Decide;
  recommended: Pick[];
  default_model: string;
  editable: boolean;
  hosted?: boolean;
  /** Saved choices that can't be used, in words. */
  problems: string[];
}
export interface ModelInfo {
  id: string; name: string; context: number | null;
  price_in: number | null; price_out: number | null;
  tools: boolean; structured: boolean; badge: string | null;
  /** The thinking levels it takes besides "auto", and what it does by itself. */
  levels: Thinking[]; default_level: string | null;
}
export interface ModelList { models: ModelInfo[]; source: "openrouter" | "offline"; error?: string }

export const ROLE_TEXT: Record<Role, { title: string; does: string; needs: "structured" | "tools"; needsText: string }> = {
  visuals: { title: "Basic", does: "Charts from files, photos, sounds, formulas, molecules",
    needs: "structured", needsText: "structured outputs" },
  exact: { title: "Exact", does: "Maps, flowcharts, graphs, geometry, sheet music",
    needs: "structured", needsText: "structured outputs" },
  interactive: { title: "Interactive", does: "Calculators, small games, simple 3D",
    needs: "structured", needsText: "structured outputs" },
  drawing: { title: "Drawings", does: "Labelled pictures, such as a heart or a cell",
    needs: "structured", needsText: "structured outputs" },
  complex: { title: "Animation and detailed 3D", does: "Engines, machines, bridges. The best model shows here.",
    needs: "structured", needsText: "structured outputs" },
  voice: { title: "Chat", does: "Answers you and decides what to show",
    needs: "tools", needsText: "tool calling" },
};

export const CHARTS_TEXT: Record<ChartsBy, { label: string; does: string }> = {
  voice: { label: "Chat", does: "Made along with the answer. Fastest." },
  visuals: { label: "Basic", does: "Made after the answer is planned. Slower." },
};

export const HEARING_TEXT: Record<Hearing, { label: string; does: string }> = {
  deepgram: { label: "Deepgram", does: "Paid. Quick to know when you have finished." },
  gemini: { label: "Gemini", does: "Free with a Google AI Studio key. Good with Hindi and Hinglish." },
};
export const TALKING_TEXT: Record<Talking, { label: string; does: string }> = {
  separate: { label: "In steps", does: "Hear, answer with the Chat model, speak with Sarvam." },
  live: { label: "Gemini Live", does: "One Google model hears, answers and speaks. Free, and quick to reply." },
};
export const LIVE_VOICES = ["Zephyr", "Puck", "Kore", "Charon", "Aoede", "Fenrir", "Leda", "Orus"];
export const LIVE_LANGUAGES: [LiveChoice["language"], string][] = [["auto", "Any"], ["en-IN", "English (India)"], ["hi-IN", "Hindi"]];
export const DECIDE_TEXT: Record<keyof Decide, { title: string; does: string }> = {
  visuals: { title: "Which visual", does: "Picks the kind of visual in a moment, instead of asking the Basic model." },
  memory: { title: "Which notes", does: "Sends only the memory notes that matter to each question. Fewer tokens." },
  photos: { title: "Which photos", does: "Looks at the photos found and keeps those that show what you asked for." },
  drawings: { title: "Check drawings", does: "Looks at a finished drawing and draws it once more when it looks wrong." },
};

export const THINKING_TEXT: Record<Thinking, string> = {
  auto: "Auto", off: "Off", low: "Low", medium: "Medium", high: "High",
};

const MODEL_ID = /^[a-z0-9][a-z0-9._-]*\/[A-Za-z0-9][A-Za-z0-9._-]*(:[a-z0-9-]+)?$/;
export const isModelId = (s: string) => s.length <= 120 && MODEL_ID.test(s.trim());

/** Our picks get the level we recommend; anything else keeps the model's own default. */
export const defaultThinking = (id: string, picks: Pick[]): Thinking =>
  picks.find((p) => p.id === id)?.thinking ?? "auto";

export function formatPrice(p: number | null | undefined): string {
  if (p == null) return "?";
  if (p === 0) return "free";
  if (p < 0) return "varies";
  if (p < 0.001) return "<$0.001";
  return `$${p < 0.1 ? p.toFixed(3).replace(/0+$/, "") : p.toFixed(2)}`;
}

export function formatContext(n: number | null | undefined): string {
  if (!n) return "";
  return n >= 1_000_000 ? `${+(n / 1_000_000).toFixed(1)}M` : `${Math.round(n / 1000)}K`;
}

export type SortKey = "recommended" | "price" | "name" | "context";

/** Search, capability filter and sort for the model list. Pure, so it is tested without a browser. */
export function filterModels(models: ModelInfo[], opts: { query?: string; needs?: "tools" | "structured" | null; sort?: SortKey }): ModelInfo[] {
  const words = (opts.query ?? "").toLowerCase().split(/\s+/).filter(Boolean);
  let out = models.filter((m) => {
    if (opts.needs && !m[opts.needs]) return false;
    const hay = `${m.id} ${m.name}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
  const known = (p: number | null) => (p == null || p < 0 ? Infinity : p);   // below zero: it varies
  const price = (m: ModelInfo) => known(m.price_in) + known(m.price_out);
  switch (opts.sort ?? "recommended") {
    case "price": out = [...out].sort((a, b) => price(a) - price(b) || a.name.localeCompare(b.name)); break;
    case "name": out = [...out].sort((a, b) => a.name.localeCompare(b.name)); break;
    case "context": out = [...out].sort((a, b) => (b.context ?? 0) - (a.context ?? 0)); break;
    default: break;   // the server already puts our picks first
  }
  return out;
}

export async function json<T>(r: Response): Promise<T> {
  if (!r.ok) {
    const said = (await r.json().catch(() => null) as { detail?: unknown } | null)?.detail;   // a body that isn't JSON leaves the status to say it
    const detail = typeof said === "string" ? said
      : Array.isArray(said) ? said.map((d: { msg?: string }) => d?.msg).filter(Boolean).join("; ") : "";
    throw new Error(detail || `the server answered ${r.status}${r.statusText ? ` ${r.statusText}` : ""}`);
  }
  return r.json() as Promise<T>;
}

export const getSettings = (f: typeof fetch = fetch) => f("/api/settings").then((r) => json<SettingsState>(r));
export const getModels = (refresh = false, f: typeof fetch = fetch) =>
  f(`/api/models${refresh ? "?refresh=1" : ""}`).then((r) => json<ModelList>(r));
export const saveSettings = (body: Partial<Record<Role, { model: string; thinking: Thinking } | null> & { charts: ChartsBy; hearing: Hearing; talking: Talking; live: LiveChoice; decide: Decide }>, f: typeof fetch = fetch) =>
  f("/api/settings", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
    .then((r) => json<SettingsState>(r));
/** Online the server only checks a key: this browser keeps it, and sends it with each request. */
export const saveKey = (name: KeyName, key: string, f: typeof fetch = fetch, online = ONLINE) =>
  f(`/api/keys/${name}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: key.trim() }) })
    .then((r) => json<SettingsState & { checked: boolean }>(r))
    .then((s) => { if (online) keepKey(name, key.trim()); return s; });
export const deleteKey = (name: KeyName, f: typeof fetch = fetch, online = ONLINE) => {
  if (online) keepKey(name, null);
  return f(`/api/keys/${name}`, { method: "DELETE" }).then((r) => json<SettingsState>(r));
};
export const resetSettings = (f: typeof fetch = fetch) =>
  f("/api/settings", { method: "DELETE" }).then((r) => json<SettingsState>(r));
