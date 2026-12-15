import { json } from "./settings-client.ts";

const MAX_INTENT = 1200;   // as in server/app/decide.py

let asked: Promise<boolean> | undefined;
/** Whether Settings has Gemini Decision look at finished drawings. Asked once: changing it reloads the page. */
export const checksDrawings = () => (asked ??= fetch("/api/decide").then((r) => json<{ drawings: boolean }>(r)).then((d) => d.drawings));

/** How well a drawing shows what was asked, 1 to 5; `looks_right` from 3. */
export const checkDrawing = (png: string, intent: string) =>
  fetch("/api/decide/drawing", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ png, intent: intent.slice(0, MAX_INTENT) }) })
    .then((r) => json<{ score: number; looks_right: boolean; reason: string }>(r));
