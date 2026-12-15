// Online, two accounts can share a browser: what each keeps in it is named with their id.

let who = "";

export function setSpace(id: string) {
  who = id;
}

/** The name to keep something under: as it is at home, with the account's id online. */
export const mine = (name: string) => (who ? name.replace(/^iui-/, `iui-${who}-`) : name);

const KEYS = "iui-keys";

export function browserKeys(): Record<string, string> {
  const raw = localStorage.getItem(mine(KEYS));
  if (!raw) return {};
  try {
    const kept = JSON.parse(raw) as unknown;
    return kept && typeof kept === "object" ? kept as Record<string, string> : {};
  } catch (err) {
    console.warn("The keys kept in this browser are unreadable", err);
    return {};
  }
}

export function keepKey(name: string, key: string | null) {
  const { [name]: _, ...rest } = browserKeys();
  localStorage.setItem(mine(KEYS), JSON.stringify(key ? { ...rest, [name]: key } : rest));
}
