import { checkUser, serverToken } from "./session.ts";
import { browserKeys } from "./space.ts";

/** Whether a request goes to this app's own server, past the sign-in. */
export function ours(input: RequestInfo | URL, origin = location.origin): boolean {
  const url = new URL(input instanceof Request ? input.url : String(input), origin);
  return url.origin === origin && url.pathname.startsWith("/api/") && !url.pathname.startsWith("/api/auth/");
}

/** The keys as the server reads them: base64 of a JSON object. */
export function keysHeader(keys: Record<string, string>): string | null {
  if (!Object.keys(keys).length) return null;
  return btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(keys))));
}

/** Online, every request to our server carries the sign-in and this browser's keys, the voice kit's too. */
export function sendSignedIn(win: Window & typeof globalThis = window) {
  const plain = win.fetch.bind(win);
  win.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    if (!ours(input, win.location.origin)) return plain(input, init);
    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
    headers.set("Authorization", `Bearer ${await serverToken()}`);
    const keys = keysHeader(browserKeys());
    if (keys) headers.set("X-IUI-Keys", keys);
    const answer = await plain(input, { ...init, headers });
    if (answer.status === 401) void checkUser().catch((err) => console.error("Could not check the sign-in:", err));
    return answer;
  };
}
