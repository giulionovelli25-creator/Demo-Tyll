"use client";
// Two-step sign-in with an authenticator app. The code step after the password, the setup (also used when a hotel group
// requires it), and the line in Settings where a manager turns it on or off for themselves. Codes are checked on the server.
import { ShieldCheck } from "lucide-react";
import { useEffect, useState } from "react";
import { TyllIcon } from "@/components/brand";
import { Badge, Button, Field, cn, textLink } from "@/components/ui";
import { ApiError, api, goToLogin, reloadTo } from "@/lib/api";
import { userById } from "@/lib/data/catalog";
import { fmtDate } from "@/lib/util";

const errorOf = (err: unknown) => {
  const left = err instanceof ApiError ? (err.body.attemptsLeft as number | undefined) : undefined;
  return err instanceof ApiError ? `${err.message}${left !== undefined ? ` ${left} attempt${left === 1 ? "" : "s"} left.` : ""}` : "Could not reach Tyll. Try again.";
};
const clean = (v: string) => v.replace(/\D/g, "").slice(0, 6);

/** Adds the account to an authenticator app by its key (or the link, on a phone), then confirms it with a first code. */
export function MfaSetup({ onDone }: { onDone: () => void }) {
  const [setup, setSetup] = useState<{ secret: string; uri: string } | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<{ secret: string; uri: string }>("/api/auth/mfa", { method: "POST", body: { action: "setup" } }).then(setSetup).catch((e) => setError(errorOf(e)));
  }, []);

  const confirm = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api("/api/auth/mfa", { method: "POST", body: { action: "confirm", code } });
      onDone();
    } catch (err) {
      setError(errorOf(err));
      setCode("");
      setBusy(false);
    }
  };

  return (
    <ol className="space-y-5 text-start text-sm text-graphite">
      <li>
        <p><span className="num me-1.5 text-ink">1.</span>Open an authenticator app on your phone, such as Microsoft Authenticator, Google Authenticator or 1Password, and add an account with this key.</p>
        <p translate="no" className="mt-2 select-all break-all rounded-[var(--radius-control)] border border-line bg-cloud px-3 py-2.5 font-mono text-[14px] tracking-[0.02em] text-ink">{setup ? setup.secret.match(/.{1,4}/g)!.join(" ") : "…"}</p>
        {setup && <a href={setup.uri} className={cn(textLink, "mt-2")}>On this phone? Open it in your authenticator app</a>}
      </li>
      <li>
        <p><span className="num me-1.5 text-ink">2.</span>Type the 6-digit code the app shows.</p>
        <form onSubmit={confirm} className="mt-2 flex items-start gap-2">
          <Field label="Code" className="w-40" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => { setCode(clean(e.target.value)); setError(""); }} error={error || undefined} />
          <Button type="submit" variant="primary" className="mt-[26px]" disabled={!setup || code.length !== 6 || busy}>{busy ? "Checking" : "Turn on"}</Button>
        </form>
      </li>
    </ol>
  );
}

/** Straight after the password: the code from the app, or setting the app up first when the group requires it. */
export function MfaScreen({ userId, mode, onDone }: { userId: string; mode: "code" | "enrol"; onDone: () => void }) {
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const user = userById[userId];

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api("/api/auth/mfa", { method: "POST", body: { action: "verify", code } });
      onDone();
    } catch (err) {
      setCode("");
      setError(errorOf(err));
      if (err instanceof ApiError && err.body.signedOut) setTimeout(goToLogin, 2500);
      setBusy(false);
    }
  };
  const signOut = async () => {
    await api("/api/auth/logout", { method: "POST", body: {} }).catch(() => undefined);
    reloadTo("/login");
  };

  return (
    <div className="waves waves-full flex min-h-screen items-center justify-center bg-paper px-6 py-10">
      <div className={cn("animate-rise w-full text-center", mode === "enrol" ? "max-w-md" : "max-w-sm")}>
        <div className="flex justify-center"><TyllIcon size={56} /></div>
        <p className="mt-6 flex items-center justify-center gap-2 text-[13px] text-steel"><ShieldCheck size={14} aria-hidden /> Two-step sign-in</p>
        <h1 className="mt-2 text-[28px] tracking-[-0.03em]">{mode === "enrol" ? "Set up two-step sign-in" : "Enter your sign-in code"}</h1>
        <p className="mt-1 text-sm text-graphite">{user?.name}</p>
        {mode === "enrol" ? (
          <>
            <p className="mx-auto mt-4 max-w-[38ch] text-sm text-graphite">Your hotel group asks everyone to sign in with a code from their phone as well as their password.</p>
            <div className="mt-6 rounded-panel border border-line bg-paper p-5 shadow-panel"><MfaSetup onDone={onDone} /></div>
          </>
        ) : (
          <form onSubmit={submit} className="mx-auto mt-7 max-w-[272px] space-y-4 text-start">
            <Field label="Code from your authenticator app" inputMode="numeric" autoComplete="one-time-code" autoFocus value={code} onChange={(e) => { setCode(clean(e.target.value)); setError(""); }} error={error || undefined} />
            <Button type="submit" variant="primary" size="lg" className="w-full" disabled={code.length !== 6 || busy}>{busy ? "Checking" : "Sign in"}</Button>
          </form>
        )}
        <button type="button" onClick={signOut} className="mt-5 block w-full text-[13px] text-steel underline-offset-4 hover:text-ink hover:underline">Sign out</button>
      </div>
    </div>
  );
}

/** Settings, Your access: your own two-step sign-in. Not shown in the public demo, which opens without sign-in. */
export function MfaLine() {
  const [state, setState] = useState<{ on: boolean; since: string | null; required: boolean; publicDemo: boolean } | null>(null);
  const [open, setOpen] = useState<"setup" | "off" | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const load = () => api<{ on: boolean; since: string | null; required: boolean; publicDemo: boolean }>("/api/auth/mfa").then((s) => {
    setState(s);
    // Settings > Security counts who uses it, so it reads again.
    window.dispatchEvent(new Event("tyll:mfa"));
  }).catch(() => setState(null));
  useEffect(() => { load(); }, []);
  if (!state || state.publicDemo) return null;

  const turnOff = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api("/api/auth/mfa", { method: "POST", body: { action: "off", code } });
      setOpen(null);
      setCode("");
      load();
    } catch (err) {
      setError(errorOf(err));
    }
  };

  return (
    <div className="mt-4 border-t border-hair pt-4 text-sm">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className="text-[13px] text-steel">Two-step sign-in</span>
        <Badge tone={state.on ? "pos" : "neutral"}>{state.on ? "On" : "Off"}</Badge>
        {state.on && state.since && <span className="text-[13px] text-steel">{`Since ${fmtDate(state.since.slice(0, 10))}`}</span>}
        {state.required && <span className="text-[13px] text-steel">Required by your hotel group</span>}
        {!state.on && open !== "setup" && <button type="button" onClick={() => setOpen("setup")} className={textLink}>Set up</button>}
        {state.on && !state.required && open !== "off" && <button type="button" onClick={() => setOpen("off")} className={textLink}>Turn off</button>}
      </div>
      {open === "setup" && <div className="mt-4 max-w-xl"><MfaSetup onDone={() => { setOpen(null); load(); }} /></div>}
      {open === "off" && (
        <form onSubmit={turnOff} className="mt-3 flex items-start gap-2">
          <Field label="Code from your authenticator app" className="w-64" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => { setCode(clean(e.target.value)); setError(""); }} error={error || undefined} />
          <Button type="submit" className="mt-[26px]" disabled={code.length !== 6}>Turn off</Button>
        </form>
      )}
    </div>
  );
}
