import type { Role } from "./settings-client.ts";

export interface Health { ok: boolean; mode: "openrouter" | "demo"; model: string | null; charts: Role }

export async function fetchHealth(fetchImpl: typeof fetch = fetch): Promise<Health | null> {
  try {
    const r = await fetchImpl("/api/health", { signal: AbortSignal.timeout(5000) });
    if (r.ok) return await r.json();
    console.warn(`The server answered ${r.status} to the health check.`);
    return null;
  } catch (e) {
    console.warn(`The server couldn't be reached: ${(e as Error).message}`);
    return null;
  }
}
