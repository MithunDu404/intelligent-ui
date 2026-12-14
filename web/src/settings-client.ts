/** Talks to /api/settings and /api/models, plus the pure helpers the settings page uses. */

export type Role = "visuals" | "voice";
export type Thinking = "auto" | "off" | "low" | "medium" | "high";
export type KeyName = "openrouter" | "deepgram" | "sarvam" | "youtube" | "wikimedia";
/** `source` is null when there is no key. `ends` is its last four characters, for this computer only. */
export interface KeyState { source: "settings" | "env" | null; ends: string | null }
export type Source = "settings" | "env" | "default";

export interface RoleState { model: string; thinking: Thinking; source: Source }
export interface Pick {
  id: string; name: string; badge: string; roles: Role[];
  price_in: number; price_out: number; why: string;
}
export interface SettingsState {
  mode: "openrouter" | "demo";
  keys: Record<KeyName, KeyState>;
  roles: Record<Role, RoleState>;
  /** Whose model makes charts, tables and timelines. */
  charts: Role;
  recommended: Pick[];
  default_model: string;
  editable: boolean;
  /** Saved choices that can't be used, in words. */
  problems: string[];
}
export interface ModelInfo {
  id: string; name: string; context: number | null;
  price_in: number | null; price_out: number | null;
  tools: boolean; structured: boolean; reasoning: boolean; badge: string | null;
}
export interface ModelList { models: ModelInfo[]; source: "openrouter" | "offline"; error?: string }

export const ROLE_TEXT: Record<Role, { title: string; does: string; needs: "structured" | "tools"; needsText: string }> = {
  visuals: { title: "Visuals", does: "Makes the visuals: diagrams, drawings, maps, 3D, formulas, widgets, and anything from a file.",
    needs: "structured", needsText: "structured outputs" },
  voice: { title: "Conversation", does: "The model you type and talk to. It answers you and decides when to show a visual.",
    needs: "tools", needsText: "tool calling" },
};

export const CHARTS_TEXT: Record<Role, { label: string; does: string }> = {
  voice: { label: "Conversation model", does: "Fastest: it makes them along with its answer. The visuals model makes everything else, and steps in when a chart doesn't come out right." },
  visuals: { label: "Visuals model", does: "It makes every visual. Slower, since it starts only after the conversation model has asked for one." },
};

export const SOURCE_TEXT: Record<Source, string> = {
  settings: "Chosen here", env: "From server/.env", default: "App default",
};

export const THINKING_TEXT: Record<Thinking, string> = {
  auto: "Model's default", off: "Off (fastest)", low: "Low", medium: "Medium", high: "High (slowest)",
};

const MODEL_ID = /^[a-z0-9][a-z0-9._-]*\/[A-Za-z0-9][A-Za-z0-9._-]*(:[a-z0-9-]+)?$/;
export const isModelId = (s: string) => s.length <= 120 && MODEL_ID.test(s.trim());

/** Our picks get thinking off; anything else keeps the model's own default. */
export const defaultThinking = (id: string, picks: Pick[]): Thinking =>
  picks.some((p) => p.id === id) ? "off" : "auto";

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
    let detail = `${r.status}`;
    try { const b = await r.json(); detail = typeof b.detail === "string" ? b.detail : JSON.stringify(b.detail); } catch { /* keep status */ }
    throw new Error(detail);
  }
  return r.json() as Promise<T>;
}

export const getSettings = (f: typeof fetch = fetch) => f("/api/settings").then((r) => json<SettingsState>(r));
export const getModels = (refresh = false, f: typeof fetch = fetch) =>
  f(`/api/models${refresh ? "?refresh=1" : ""}`).then((r) => json<ModelList>(r));
export const saveSettings = (body: Partial<Record<Role, { model: string; thinking: Thinking }> & { charts: Role }>, f: typeof fetch = fetch) =>
  f("/api/settings", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
    .then((r) => json<SettingsState>(r));
export const saveKey = (name: KeyName, key: string, f: typeof fetch = fetch) =>
  f(`/api/keys/${name}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key }) })
    .then((r) => json<SettingsState & { checked: boolean }>(r));
export const deleteKey = (name: KeyName, f: typeof fetch = fetch) => f(`/api/keys/${name}`, { method: "DELETE" }).then((r) => json<SettingsState>(r));
export const resetSettings = (f: typeof fetch = fetch) =>
  f("/api/settings", { method: "DELETE" }).then((r) => json<SettingsState>(r));
