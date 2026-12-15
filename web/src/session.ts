// Signing in online, with Neon Auth (Better Auth), as PaceExpense does. The sign-in itself is a cookie no script can
// read; from it comes a token for the server, good for a quarter of an hour. Both go through this site's /api/auth.

export const ONLINE = import.meta.env?.VITE_ONLINE === "1";

export interface User { id: string; email: string }

export class AuthError extends Error {
  code: string;
  constructor(message: string, code: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "AuthError";
    this.code = code;
  }
}

export const UNREACHABLE = "UNREACHABLE";
const NO_CONNECTION = "The server can't be reached. Check the connection and try again.";
const USER_KEY = "iui-user";
const MINUTE_MS = 60_000;

/** One request to Neon Auth: a POST when there is a body. */
export async function authRequest(path: string, body?: Record<string, unknown>): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(`/api/auth/${path}`, body && {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch (err) {
    throw new AuthError(NO_CONNECTION, UNREACHABLE, { cause: err });
  }
  if (response.ok) return response;
  const problem = await response.json().catch(() => ({})) as { code?: string; message?: string; detail?: string };
  const said = problem.message ?? problem.detail;
  if (response.status >= 500) throw new AuthError(said ?? NO_CONNECTION, UNREACHABLE);
  throw new AuthError(said ?? `The server answered ${response.status}.`, response.status === 429 ? "TOO_MANY_REQUESTS" : problem.code ?? "");
}

/** Whoever was signed in last time, so the app opens at once while the sign-in is checked. */
export function storedUser(): User | null {
  const raw = localStorage.getItem(USER_KEY);
  if (!raw) return null;
  try {
    const { id, email } = JSON.parse(raw) as User;
    return typeof id === "string" && typeof email === "string" ? { id, email } : null;
  } catch (err) {
    console.warn("The saved sign-in is unreadable", err);
    return null;
  }
}

let token: { value: string; until: number } | null = null;
let asking: Promise<User | null> | null = null;
const listeners = new Set<(user: User | null) => void>();

/** Tells who is signed in, each time that is checked or changes in another tab. */
export function onUser(listener: (user: User | null) => void): () => void {
  const onStorage = (e: StorageEvent) => {
    if (e.key !== USER_KEY) return;
    token = null;
    listener(storedUser());
  };
  listeners.add(listener);
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

function setUser(user: User | null) {
  if (user) localStorage.setItem(USER_KEY, JSON.stringify(user));
  else localStorage.removeItem(USER_KEY);
  listeners.forEach((l) => l(user));
}

/** When a token runs out, counted from now because this device's clock may be wrong. */
export function keep(jwt: string, now = Date.now()) {
  const { iat, exp } = JSON.parse(atob(jwt.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))) as { iat: number; exp: number };
  token = { value: jwt, until: now + (exp - iat) * 1000 - MINUTE_MS };
}

/** Asks the server who is signed in. Throws when it can't be reached, which is not the same as nobody. */
export function checkUser(): Promise<User | null> {
  asking ??= (async () => {
    const response = await authRequest("get-session");
    const session = await response.json() as { user: { id: string; email: string } } | null;
    const jwt = response.headers.get("set-auth-jwt");
    if (session && !jwt) throw new AuthError("Neon Auth sent no token for the server.", "");
    token = null;
    if (jwt) keep(jwt);
    const user = session && { id: session.user.id, email: session.user.email };
    setUser(user);
    return user;
  })().finally(() => {
    asking = null;
  });
  return asking;
}

/** Finds out who just signed in. */
export async function signedIn(): Promise<void> {
  if (asking) await asking.catch(() => null);   // a check already on its way was made before the sign-in
  if (!await checkUser()) throw new AuthError("This browser blocked the sign-in cookie. Allow cookies for this site, then try again.", "NO_COOKIE");
}

/** The token for the server, renewed when it is about to run out. */
export async function serverToken(now = Date.now()): Promise<string> {
  if (!token || token.until < now) await checkUser();
  if (!token) throw new AuthError("You are signed out. Sign in again.", "SIGNED_OUT");
  return token.value;
}

export async function signOutHere(): Promise<void> {
  await authRequest("sign-out", {});
  token = null;
  setUser(null);
}
