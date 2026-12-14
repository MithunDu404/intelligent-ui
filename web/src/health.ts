export interface Health { ok: boolean; mode: "openrouter" | "demo"; model: string | null }

export async function fetchHealth(fetchImpl: typeof fetch = fetch): Promise<Health | null> {
  try {
    const r = await fetchImpl("/api/health", { signal: AbortSignal.timeout(5000) });
    return r.ok ? await r.json() : null;
  } catch { return null; }
}
