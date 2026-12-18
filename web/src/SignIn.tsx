import { useEffect, useId, useState, type FormEvent, type ReactNode } from "react";
import { AuthError, authRequest, checkUser, onUser, signedIn, storedUser, UNREACHABLE, type User } from "./session.ts";
import { Dust } from "./Dust.tsx";
import { Wordmark } from "./Logo.tsx";
import { Notice } from "./Notice.tsx";
import { keepFocus } from "./keep-focus.ts";
import { Sky } from "./Sky.tsx";
import { setSpace } from "./space.ts";

const WORDS: Record<string, string> = {
  INVALID_EMAIL_OR_PASSWORD: "That email and password do not match.",
  EMAIL_PASSWORD_SIGN_UP_DISABLED: "New accounts are turned off.",
  USER_ALREADY_EXISTS: "There is already an account with that email. Sign in instead.",
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: "There is already an account with that email. Sign in instead.",
  INVALID_OTP: "That code is not right. Check the newest email.",
  OTP_EXPIRED: "That code has expired. Ask for a new one.",
  TOO_MANY_ATTEMPTS: "Too many wrong codes. Ask for a new one.",
  USER_NOT_FOUND: "That code is not right. Check the newest email.",   // the same as a wrong code, so nobody learns who has an account
  TOO_MANY_REQUESTS: "Too many tries. Wait a few minutes, then try again.",
  INVALID_ORIGIN: "Neon does not know this address yet. Add it to the trusted domains in Neon's Auth settings.",
};

const problemOf = (err: unknown) => {
  if (err instanceof AuthError) return WORDS[err.code] ?? err.message;
  console.error("Signing in failed", err);
  return err instanceof Error ? err.message : String(err);
};

type Mode = "login" | "signup" | "reset" | "new-password" | "confirm";

const COPY: Record<Mode, { title: string; hint: string; action: string; busy: string }> = {
  login: { title: "Sign in", hint: "Your chats, apps and keys stay with your account.", action: "Sign in", busy: "Signing in…" },
  signup: { title: "Create an account", hint: "You'll add your own API keys after this. They stay in this browser.", action: "Create account", busy: "Creating account…" },
  reset: { title: "Reset your password", hint: "We'll email you a code to set a new one.", action: "Send the code", busy: "Sending…" },
  "new-password": { title: "Set a new password", hint: "Enter the code from the email, and the password you want.", action: "Save and sign in", busy: "Saving…" },
  confirm: { title: "Confirm your email", hint: "Enter the code we emailed you.", action: "Confirm", busy: "Checking…" },
};

const MIN_PASSWORD = 8;

/** Online, the app opens only for someone signed in, and each account keeps its own things in this browser. */
export function SignedIn({ children }: { children: (user: User) => ReactNode }) {
  const [user, setUser] = useState<User | null | undefined>(() => storedUser() ?? undefined);
  const [problem, setProblem] = useState("");

  useEffect(() => {
    const off = onUser((next) => setUser((prev) => (next && prev?.id === next.id && prev.email === next.email ? prev : next)));
    checkUser().catch((err) => {
      if (!(err instanceof AuthError && err.code === UNREACHABLE)) console.error("Could not check the sign-in:", err);
      setUser((prev) => prev ?? null);
      setProblem(problemOf(err));
    });
    return off;
  }, []);

  if (!user) return (
    <>
      <Sky />
      <div className="gate">
        <Dust />
        <header><a href="/welcome/" aria-label="Intelligent UI: what it does"><Wordmark /></a></header>
        <main className="sign-in" aria-busy={user === undefined}>
          {user === undefined ? <p className="muted">Checking your sign-in…</p> : <SignInPage problem={problem} />}
          <div className="horizon" aria-hidden="true" />
        </main>
      </div>
    </>
  );
  setSpace(user.id);
  return <>{children(user)}</>;
}

function SignInPage({ problem }: { problem: string }) {
  const id = useId();
  const [mode, setMode] = useState<Mode>("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [shown, setShown] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(problem);
  const [told, setTold] = useState("");
  const copy = COPY[mode];
  const byCode = mode === "new-password" || mode === "confirm";
  const address = email.trim();

  useEffect(() => () => { if (matchMedia("(pointer: fine)").matches) keepFocus("prompt"); }, []);   // signed in: on to the text box

  const switchTo = (next: Mode) => {
    setMode(next);
    setCode("");
    if (next === "new-password") setPassword("");
    setError("");
    setTold("");
  };

  const signIn = async () => {
    try {
      await authRequest("sign-in/email", { email: address, password });
      await signedIn();
    } catch (err) {
      if (err instanceof AuthError && err.code === "EMAIL_NOT_VERIFIED") return switchTo("confirm");
      setError(problemOf(err));
    }
  };

  const sendCode = async () => {
    try {
      if (mode === "confirm") await authRequest("email-otp/send-verification-otp", { email: address, type: "email-verification" });
      else await authRequest("email-otp/request-password-reset", { email: address });
    } catch (err) {
      return setError(problemOf(err));
    }
    if (mode === "reset") switchTo("new-password");
    setTold(mode === "confirm" ? "A new code is on its way. Check spam too." : "If there is an account with that email, a code is on its way. Check spam too.");
  };

  const submit = async () => {
    try {
      if (mode === "reset") return await sendCode();
      if (mode === "login") return await signIn();
      if (mode === "signup") {
        const answer = await authRequest("sign-up/email", { email: address, password, name: address.split("@")[0] });
        const { token } = await answer.json() as { token: string | null };
        if (!token) return switchTo("confirm");   // the address has to be confirmed first
        return await signedIn();
      }
      if (mode === "confirm") {
        await authRequest("email-otp/verify-email", { email: address, otp: code.trim() });
        return await signIn();
      }
      await authRequest("email-otp/reset-password", { email: address, otp: code.trim(), password });
      await signIn();
    } catch (err) {
      setError(problemOf(err));
    }
  };

  const during = async (work: () => Promise<void>) => {
    setBusy(true);
    setError("");
    setTold("");
    await work();
    setBusy(false);
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    void during(submit);
  };

  return (
    <>
      <h1>{copy.title}</h1>
      <p className="muted">{copy.hint}</p>
      <form className={`connector-form${busy ? " sign-in-busy" : ""}`} onSubmit={onSubmit}>
        <span className="comet" aria-hidden="true" />
        {(mode === "login" || mode === "signup") && (
          <div className="switch" role="group" aria-label="Sign in or create an account">
            <button type="button" aria-pressed={mode === "login"} onClick={() => switchTo("login")}>Sign in</button>
            <button type="button" aria-pressed={mode === "signup"} onClick={() => switchTo("signup")}>New account</button>
          </div>
        )}
        {error && <Notice compact>{error}</Notice>}
        {told && <p className="ok-text" role="status">{told}</p>}
        <label htmlFor={`${id}-email`}>Email</label>
        <input id={`${id}-email`} type="email" value={email} onChange={(e) => setEmail(e.target.value)} required readOnly={byCode}
          autoComplete="username" autoCapitalize="none" spellCheck={false} />
        {byCode && <>
          <label htmlFor={`${id}-code`}>Code</label>
          <input id={`${id}-code`} inputMode="numeric" value={code} onChange={(e) => setCode(e.target.value)} required autoComplete="one-time-code" />
        </>}
        {mode !== "reset" && mode !== "confirm" && <>
          <label htmlFor={`${id}-password`}>{mode === "new-password" ? "New password" : "Password"}
            {mode !== "login" && <span className="muted"> (at least {MIN_PASSWORD} characters)</span>}</label>
          <input id={`${id}-password`} type={shown ? "text" : "password"} value={password} onChange={(e) => setPassword(e.target.value)} required
            minLength={mode === "login" ? undefined : MIN_PASSWORD} autoComplete={mode === "login" ? "current-password" : "new-password"} />
          <label className="sign-in-show"><input type="checkbox" checked={shown} onChange={(e) => setShown(e.target.checked)} /> Show password</label>
        </>}
        <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? copy.busy : copy.action}</button>
        {mode !== "signup" && (
          <div className="sign-in-more">
            <button type="button" className="link" onClick={() => switchTo(mode === "login" ? "reset" : "login")}>
              {mode === "login" ? "Forgot your password?" : "Back to sign in"}
            </button>
            {byCode && <button type="button" className="link" disabled={busy} onClick={() => void during(sendCode)}>Send a new code</button>}
          </div>
        )}
      </form>
    </>
  );
}
