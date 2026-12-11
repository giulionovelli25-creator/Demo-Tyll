// Server-side accounts, sessions, PIN verification, lockouts and the audit log.
// Runs only on the server (it reads and writes the local auth store with node:fs).
import { workspaceId } from "./workspace";
import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { userById } from "../data/catalog";
import { dataFile } from "./data-file";
import type { Role, User } from "../types";
import { DEFAULT_ORG, orgOfUser, orgOfUserId } from "../domain/orgs";
import { currentOrg } from "./tenant";
import { matchCode, newTotpSecret, otpauthUri } from "./totp";

// ---- Policy -----------------------------------------------------------------
const seconds = (name: string, fallback: number) => (Number(process.env[name]) > 0 ? Number(process.env[name]) : fallback) * 1000;

export const AUTH_POLICY = {
  sessionIdleMs: seconds("TYLL_SESSION_IDLE_SECONDS", 60 * 60),
  sessionMaxMs: seconds("TYLL_SESSION_MAX_SECONDS", 12 * 60 * 60),
  pinIdleMs: seconds("TYLL_PIN_IDLE_SECONDS", 10 * 60),
  loginMaxFailures: 5,
  loginLockMs: 15 * 60 * 1000,
  pinMaxFailures: 5,
  pinLockMs: 15 * 60 * 1000,
};

export const SESSION_COOKIE = "tyll_session";
export const DEMO_MODE = process.env.TYLL_DEMO_MODE !== "off";

/** Everyone except operational staff must unlock management information with a PIN. */
export const pinRequired = (role: Role) => !publicDemo() && role !== "employee";

/**
 * Public demo (TYLL_PUBLIC_DEMO=on): visitors enter from a welcome screen with no password or PIN, and switch between a
 * few fictional roles. Accounts, passwords and PINs stay in place and are used again as soon as the flag is off.
 * Read at call time, so tests can switch it.
 */
export const publicDemo = () => process.env.TYLL_PUBLIC_DEMO === "on";

/** The roles a public visitor can switch between, in order. The first is where the demo starts. */
export const PUBLIC_DEMO_ROLES = [
  { userId: "u-buy", label: "Purchasing Manager" },
  { userId: "u-fnb", label: "F&B Director" },
  { userId: "u-chef", label: "Head Chef" },
  { userId: "u-fc", label: "Financial Controller" },
  // Bar Azulejo's manager: requisitions from the bar and the empty bottles photo (photo capture, 23 November 2026).
  { userId: "u-lby", label: "Bar Manager" },
  // The separate demo group (Berlin, Muscat, Dubai): the regional manager over all three, and Muscat's buyer.
  { userId: "u-sol-rm", label: "Regional Manager", group: "Solenne Hotels: Berlin, Muscat, Dubai" },
  { userId: "u-sol-buy", label: "Purchasing, Muscat", group: "Solenne Hotels: Berlin, Muscat, Dubai" },
] as { userId: string; label: string; group?: string }[];
/** Used only when a deep link opens a page none of the four roles can see. */
const PUBLIC_DEMO_FALLBACK = ["u-gm", "u-emp", "u-store"];

/** A demo role that may open a module: the preferred one first, then the others. */
export function demoRoleFor(canOpen: (user: User) => boolean, preferred?: string): string | null {
  const order = [...(preferred ? [preferred] : []), ...PUBLIC_DEMO_ROLES.map((r) => r.userId), ...PUBLIC_DEMO_FALLBACK];
  return order.find((id) => userById[id] && canOpen(userById[id])) ?? null;
}

/** Starts a session without a password, for the public demo only. Ends the previous session when switching. */
export function startDemoSession(userId: string, ip: string, previous?: string): { ok: true; token: string; user: User } | Failure {
  if (!publicDemo()) return { ok: false, status: 403, error: "Not available." };
  const allowed = [...PUBLIC_DEMO_ROLES.map((r) => r.userId), ...PUBLIC_DEMO_FALLBACK];
  if (!allowed.includes(userId) || !userById[userId] || !load().accounts[userId]) return { ok: false, status: 403, error: "That role is not part of the demo." };
  const now = Date.now();
  const token = randomBytes(32).toString("base64url");
  mutate((st) => {
    if (previous) delete st.sessions[tokenKey(previous)];
    st.sessions[tokenKey(token)] = { userId, createdAt: now, lastSeenAt: now, pinVerifiedAt: null, pinActiveAt: null };
    for (const [k, v] of Object.entries(st.sessions)) if (expired(v, now)) delete st.sessions[k];
  });
  audit(userId, "Public demo session", "", ip);
  return { ok: true, token, user: userById[userId] };
}

// ---- Secrets ----------------------------------------------------------------
const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 32 };

export function hashSecret(secret: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(secret.normalize("NFKC"), salt, SCRYPT.keylen, { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p });
  return `scrypt$${SCRYPT.N}$${salt.toString("base64")}$${hash.toString("base64")}`;
}

export function verifySecret(secret: string, stored: string): boolean {
  const [alg, n, salt, hash] = stored.split("$");
  if (alg !== "scrypt" || !salt || !hash) return false;
  const expected = Buffer.from(hash, "base64");
  const got = scryptSync(secret.normalize("NFKC"), Buffer.from(salt, "base64"), expected.length, { N: Number(n), r: SCRYPT.r, p: SCRYPT.p });
  return got.length === expected.length && timingSafeEqual(got, expected);
}

/** Session tokens are stored only as hashes, so a copy of the store cannot be replayed. */
const tokenKey = (token: string) => createHash("sha256").update(token).digest("base64url");

// ---- Store ------------------------------------------------------------------
interface AccountRecord {
  userId: string;
  email: string;
  passwordHash: string;
  pinHash: string;
  failedLogins: number;
  lockedUntil: number | null;
  failedPins: number;
  pinLockedUntil: number | null;
  /** Two-step sign-in with an authenticator app: the shared secret, when it was turned on, and the last code step used. */
  mfa?: { secret: string; enabledAt: string; lastStep: number };
  /** A secret shown during setup, kept until the person confirms it with a first code. */
  mfaSetup?: { secret: string; at: number };
  failedMfa?: number;
}

interface SessionRecord {
  userId: string;
  createdAt: number;
  lastSeenAt: number;
  pinVerifiedAt: number | null;
  pinActiveAt: number | null;
  /** Two-step sign-in still to do after the password: a code from the app, or setting the app up first. */
  mfa?: "code" | "enrol" | null;
}

/** Sign-in rules a hotel group sets for all its people (Settings > Security). */
export interface OrgSecurity {
  requireMfa: boolean;
  changedAt?: string;
  changedBy?: string;
}

export interface AuditRecord {
  at: string;
  userId: string | null;
  action: string;
  detail: string;
  ip: string;
  /** Public demo: the visitor's workspace, so each visitor sees only their own sign-ins and changes. */
  ws?: string;
  /** The hotel group of the person, so each group's admins see only their own group's sign-ins. */
  org?: string;
}

interface StoreShape {
  version: 1;
  accounts: Record<string, AccountRecord>;
  sessions: Record<string, SessionRecord>;
  audit: AuditRecord[];
  /** Per hotel group: whether everyone must use two-step sign-in. Absent means not required. */
  orgs?: Record<string, OrgSecurity>;
}

const storePath = () => process.env.TYLL_AUTH_STORE ?? dataFile("auth.json");
const seedPath = () => process.env.TYLL_DEMO_ACCOUNTS ?? path.join(process.cwd(), "config", "demo-accounts.json");

interface DemoAccount {
  userId: string;
  email: string;
  password: string;
  pin: string;
}

export function demoAccounts(): DemoAccount[] {
  return (JSON.parse(fs.readFileSync(seedPath(), "utf8")) as { accounts: DemoAccount[] }).accounts.filter((a) => userById[a.userId]);
}

let cache: { mtime: number; data: StoreShape } | null = null;

function seed(): StoreShape {
  const accounts: Record<string, AccountRecord> = {};
  for (const a of demoAccounts()) {
    if (!/^\d{4,6}$/.test(a.pin)) throw new Error(`PIN for ${a.userId} must be 4 to 6 digits.`);
    accounts[a.userId] = { userId: a.userId, email: a.email.toLowerCase(), passwordHash: hashSecret(a.password), pinHash: hashSecret(a.pin), failedLogins: 0, lockedUntil: null, failedPins: 0, pinLockedUntil: null };
  }
  return { version: 1, accounts, sessions: {}, audit: [] };
}

function load(): StoreShape {
  const file = storePath();
  if (!fs.existsSync(file)) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    save(seed());
  }
  const mtime = fs.statSync(file).mtimeMs;
  if (!cache || cache.mtime !== mtime) cache = { mtime, data: JSON.parse(fs.readFileSync(file, "utf8")) as StoreShape };
  // Demo accounts added after the store was created are added to it; existing accounts keep their state.
  const missing = demoAccounts().filter((a) => !cache!.data.accounts[a.userId]);
  if (missing.length) {
    const fresh = seed();
    for (const a of missing) cache.data.accounts[a.userId] = fresh.accounts[a.userId];
    save(cache.data);
  }
  return cache.data;
}

function save(data: StoreShape) {
  const file = storePath();
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data), { mode: 0o600 });
  fs.renameSync(tmp, file);
  cache = { mtime: fs.statSync(file).mtimeMs, data };
}

function mutate<T>(run: (s: StoreShape) => T): T {
  const s = load();
  const out = run(s);
  save(s);
  return out;
}

export function audit(userId: string | null, action: string, detail: string, ip: string) {
  mutate((s) => {
    const ws = workspaceId() ?? undefined;
    const org = orgOfUserId(userId) ?? undefined;
    // Opening pages loads the records each time; the log keeps one "Data loaded" per person per 15 minutes, so the
    // changes people make are not buried under page loads.
    if (action === "Data loaded") {
      const last = s.audit.find((a) => a.userId === userId && a.action === action && (a.ws ?? undefined) === ws);
      if (last && Date.now() - Date.parse(last.at) < 15 * 60_000) return;
    }
    s.audit.unshift({ at: new Date().toISOString(), userId, action, detail, ip, ...(ws ? { ws } : {}), ...(org ? { org } : {}) });
    s.audit = s.audit.slice(0, 2000);
  });
}

/**
 * The access log of one hotel group, by default the request's. Entries of another group are never returned. A failed
 * sign-in with an email nobody has belongs to no group and is shown to the demo's own group, as before groups existed.
 * In the public demo a visitor sees only the entries of their own workspace, never another visitor's.
 */
export function readAudit(limit = 300, org = currentOrg()): AuditRecord[] {
  const all = load().audit.filter((a) => (a.org ?? orgOfUserId(a.userId) ?? DEFAULT_ORG) === org);
  if (!publicDemo()) return all.slice(0, limit);
  const ws = workspaceId();
  return ws ? all.filter((a) => a.ws === ws).slice(0, limit) : [];
}

// ---- Login ------------------------------------------------------------------
export type Failure = { ok: false; status: 401 | 403 | 423 | 429; error: string; retryAfter?: number; attemptsLeft?: number };

const DUMMY_HASH = hashSecret("not-a-real-password");

export function login(email: string, password: string, ip: string): { ok: true; token: string; user: User; mfa: "code" | "enrol" | null } | Failure {
  const now = Date.now();
  const s = load();
  const account = Object.values(s.accounts).find((a) => a.email === email.trim().toLowerCase());
  if (!account) {
    verifySecret(password, DUMMY_HASH); // Same work either way, so response time does not reveal which emails exist.
    audit(null, "Sign-in failed", `Unknown email ${email.slice(0, 80)}`, ip);
    return { ok: false, status: 401, error: "Email or password is not correct." };
  }
  if (account.lockedUntil && account.lockedUntil > now) {
    audit(account.userId, "Sign-in blocked", "Account temporarily locked", ip);
    return { ok: false, status: 429, error: "Too many attempts. Try again later.", retryAfter: Math.ceil((account.lockedUntil - now) / 1000) };
  }
  if (!verifySecret(password, account.passwordHash)) {
    const failures = account.failedLogins + 1;
    const locked = failures >= AUTH_POLICY.loginMaxFailures;
    mutate((st) => {
      st.accounts[account.userId].failedLogins = locked ? 0 : failures;
      st.accounts[account.userId].lockedUntil = locked ? now + AUTH_POLICY.loginLockMs : null;
    });
    audit(account.userId, locked ? "Account locked" : "Sign-in failed", locked ? `${failures} failed attempts` : "Wrong password", ip);
    return locked
      ? { ok: false, status: 429, error: "Too many attempts. Try again in 15 minutes.", retryAfter: AUTH_POLICY.loginLockMs / 1000 }
      : { ok: false, status: 401, error: "Email or password is not correct.", attemptsLeft: AUTH_POLICY.loginMaxFailures - failures };
  }
  const token = randomBytes(32).toString("base64url");
  // Two-step sign-in: a code if the person has turned it on, or setting it up first if their group requires it. Never in
  // the public demo, which opens straight into the app: there it is a feature shown in Settings > Security, not a step.
  const mfa = publicDemo() ? null : account.mfa ? "code" : orgSecurity(orgOfUser(userById[account.userId])).requireMfa ? "enrol" : null;
  mutate((st) => {
    st.accounts[account.userId].failedLogins = 0;
    st.accounts[account.userId].lockedUntil = null;
    st.sessions[tokenKey(token)] = { userId: account.userId, createdAt: now, lastSeenAt: now, pinVerifiedAt: null, pinActiveAt: null, mfa };
    // Drop expired sessions while we are here.
    for (const [k, v] of Object.entries(st.sessions)) if (expired(v, now)) delete st.sessions[k];
  });
  audit(account.userId, mfa ? "Password accepted" : "Signed in", mfa === "code" ? "Waiting for the two-step code" : mfa === "enrol" ? "Two-step sign-in must be set up first" : "", ip);
  return { ok: true, token, user: userById[account.userId], mfa };
}

const expired = (v: SessionRecord, now: number) => now - v.lastSeenAt > AUTH_POLICY.sessionIdleMs || now - v.createdAt > AUTH_POLICY.sessionMaxMs;

// ---- Sessions ---------------------------------------------------------------
export interface SessionView {
  user: User;
  /** Two-step sign-in still to do. Until it is done the session opens nothing. */
  mfa: "code" | "enrol" | null;
  pinRequired: boolean;
  pinUnlocked: boolean;
  pinExpiresAt: number | null;
  sessionExpiresAt: number;
}

/** Looks up a session, ending it if it has expired. Activity counts towards keeping it alive. */
export function resolveSession(token: string | undefined, opts: { touch?: boolean; pinActivity?: boolean } = {}): SessionView | null {
  if (!token) return null;
  const now = Date.now();
  const key = tokenKey(token);
  const s = load();
  const rec = s.sessions[key];
  const user = rec ? userById[rec.userId] : undefined;
  if (!rec || !user) return null;
  if (expired(rec, now)) {
    mutate((st) => delete st.sessions[key]);
    return null;
  }
  const required = pinRequired(user.role);
  let unlocked = !required || (rec.pinActiveAt !== null && now - rec.pinActiveAt <= AUTH_POLICY.pinIdleMs);
  if (required && rec.pinVerifiedAt && !unlocked) {
    mutate((st) => {
      st.sessions[key].pinVerifiedAt = null;
      st.sessions[key].pinActiveAt = null;
    });
    unlocked = false;
  }
  // Write at most every 15 seconds, to keep the store quiet under normal use.
  const stale = now - rec.lastSeenAt > 15000 || (opts.pinActivity && unlocked && required && now - (rec.pinActiveAt ?? 0) > 15000);
  if (opts.touch && stale) {
    mutate((st) => {
      st.sessions[key].lastSeenAt = now;
      if (opts.pinActivity && unlocked && required) st.sessions[key].pinActiveAt = now;
    });
  }
  const fresh = load().sessions[key] ?? rec;
  return {
    user,
    // The public demo never asks for a code, whatever an older session or setting says.
    mfa: publicDemo() ? null : fresh.mfa ?? null,
    pinRequired: required,
    pinUnlocked: unlocked,
    pinExpiresAt: required && unlocked && fresh.pinActiveAt ? fresh.pinActiveAt + AUTH_POLICY.pinIdleMs : null,
    sessionExpiresAt: Math.min(fresh.lastSeenAt + AUTH_POLICY.sessionIdleMs, fresh.createdAt + AUTH_POLICY.sessionMaxMs),
  };
}

export function verifyPin(token: string | undefined, pin: string, ip: string): { ok: true } | (Failure & { signedOut?: boolean }) {
  const view = resolveSession(token);
  if (!token || !view) return { ok: false, status: 401, error: "Your session has ended. Sign in again." };
  if (!view.pinRequired) return { ok: true };
  const now = Date.now();
  const account = load().accounts[view.user.id];
  if (account.pinLockedUntil && account.pinLockedUntil > now) {
    return { ok: false, status: 429, error: "PIN entry is locked. Try again later.", retryAfter: Math.ceil((account.pinLockedUntil - now) / 1000) };
  }
  if (!/^\d{4,6}$/.test(pin) || !verifySecret(pin, account.pinHash)) {
    const failures = account.failedPins + 1;
    if (failures >= AUTH_POLICY.pinMaxFailures) {
      // Too many wrong PINs: lock PIN entry and end the session, so the password is needed again.
      mutate((st) => {
        st.accounts[view.user.id].failedPins = 0;
        st.accounts[view.user.id].pinLockedUntil = now + AUTH_POLICY.pinLockMs;
        delete st.sessions[tokenKey(token)];
      });
      audit(view.user.id, "PIN locked", `${failures} wrong PINs, session ended`, ip);
      return { ok: false, status: 429, error: "Too many wrong PINs. You have been signed out for 15 minutes.", retryAfter: AUTH_POLICY.pinLockMs / 1000, signedOut: true };
    }
    mutate((st) => (st.accounts[view.user.id].failedPins = failures));
    audit(view.user.id, "PIN failed", "", ip);
    return { ok: false, status: 401, error: "That PIN is not right.", attemptsLeft: AUTH_POLICY.pinMaxFailures - failures };
  }
  mutate((st) => {
    st.accounts[view.user.id].failedPins = 0;
    st.accounts[view.user.id].pinLockedUntil = null;
    st.sessions[tokenKey(token)].pinVerifiedAt = now;
    st.sessions[tokenKey(token)].pinActiveAt = now;
  });
  audit(view.user.id, "Unlocked with PIN", "", ip);
  return { ok: true };
}

export function lockSession(token: string | undefined, ip: string) {
  const view = resolveSession(token);
  if (!token || !view) return;
  mutate((st) => {
    st.sessions[tokenKey(token)].pinVerifiedAt = null;
    st.sessions[tokenKey(token)].pinActiveAt = null;
  });
  audit(view.user.id, "Locked", "", ip);
}

export function logout(token: string | undefined, ip: string) {
  if (!token) return;
  const rec = load().sessions[tokenKey(token)];
  if (!rec) return;
  mutate((st) => delete st.sessions[tokenKey(token)]);
  audit(rec.userId, "Signed out", "", ip);
}

// ---- Two-step sign-in (MFA) -------------------------------------------------------------------------------------------

/** A hotel group's sign-in rules. Not required unless an admin of the group switches it on. */
export const orgSecurity = (orgId: string): OrgSecurity => load().orgs?.[orgId] ?? { requireMfa: false };

/** Switches "Require two-step sign-in for everyone" for a group. Applies at each person's next sign-in. */
export function setRequireMfa(orgId: string, on: boolean, byUserId: string, ip: string) {
  mutate((st) => {
    st.orgs = { ...(st.orgs ?? {}), [orgId]: { requireMfa: on, changedAt: new Date().toISOString(), changedBy: byUserId } };
  });
  audit(byUserId, on ? "Two-step sign-in required for everyone" : "Two-step sign-in no longer required", "Applies from each person's next sign-in", ip);
}

/** One person's own two-step sign-in: whether it is on and since when, and whether their group requires it. */
export function mfaOf(userId: string): { on: boolean; since: string | null; required: boolean } {
  const a = load().accounts[userId];
  return { on: !!a?.mfa, since: a?.mfa?.enabledAt ?? null, required: !!userById[userId] && orgSecurity(orgOfUser(userById[userId])).requireMfa };
}

/** Who has two-step sign-in turned on, for the people given. People with no account are left out. */
export function mfaStatus(userIds: string[]): Record<string, boolean> {
  const s = load();
  return Object.fromEntries(userIds.filter((id) => s.accounts[id]).map((id) => [id, !!s.accounts[id].mfa]));
}

type SessionFailure = Failure & { signedOut?: boolean };

/** The live session behind a token, also while two-step sign-in is still to do. */
function sessionOf(token: string | undefined): { key: string; rec: SessionRecord; account: AccountRecord } | null {
  const view = token ? resolveSession(token) : null;
  if (!token || !view) return null;
  const key = tokenKey(token);
  const s = load();
  return s.sessions[key] && s.accounts[view.user.id] ? { key, rec: s.sessions[key], account: s.accounts[view.user.id] } : null;
}

/** Starts setting up the authenticator app: a new secret, shown once, kept until the first code confirms it. */
export function startMfaSetup(token: string | undefined): { ok: true; secret: string; uri: string } | Failure {
  const ses = sessionOf(token);
  if (!ses) return { ok: false, status: 401, error: "Sign in to continue." };
  if (ses.rec.mfa === "code") return { ok: false, status: 403, error: "Enter your code first." };
  const secret = newTotpSecret();
  mutate((st) => (st.accounts[ses.account.userId].mfaSetup = { secret, at: Date.now() }));
  return { ok: true, secret, uri: otpauthUri(secret, ses.account.email) };
}

/** Confirms the setup with a first code from the app. Turns two-step sign-in on and finishes a sign-in that was waiting for it. */
export function confirmMfaSetup(token: string | undefined, code: string, ip: string): { ok: true } | Failure {
  const ses = sessionOf(token);
  if (!ses) return { ok: false, status: 401, error: "Sign in to continue." };
  const setup = ses.account.mfaSetup;
  if (!setup || Date.now() - setup.at > 15 * 60 * 1000) return { ok: false, status: 403, error: "Start the setup again: the key has expired." };
  const step = matchCode(setup.secret, code);
  if (step === null) {
    audit(ses.account.userId, "Two-step setup code wrong", "", ip);
    return { ok: false, status: 401, error: "That code is not right. Check the time on your phone and try the newest code." };
  }
  mutate((st) => {
    const a = st.accounts[ses.account.userId];
    a.mfa = { secret: setup.secret, enabledAt: new Date().toISOString(), lastStep: step };
    delete a.mfaSetup;
    a.failedMfa = 0;
    if (st.sessions[ses.key]) st.sessions[ses.key].mfa = null;
  });
  audit(ses.account.userId, "Two-step sign-in turned on", "Authenticator app", ip);
  return { ok: true };
}

/** Checks the code after the password. Five wrong codes end the session, so the password is needed again. */
export function verifyMfa(token: string | undefined, code: string, ip: string): { ok: true } | SessionFailure {
  const ses = sessionOf(token);
  if (!ses) return { ok: false, status: 401, error: "Your session has ended. Sign in again." };
  if (ses.rec.mfa !== "code" || !ses.account.mfa) return { ok: true };
  const step = matchCode(ses.account.mfa.secret, code, Date.now(), ses.account.mfa.lastStep);
  if (step === null) {
    const failures = (ses.account.failedMfa ?? 0) + 1;
    if (failures >= AUTH_POLICY.pinMaxFailures) {
      mutate((st) => {
        st.accounts[ses.account.userId].failedMfa = 0;
        delete st.sessions[ses.key];
      });
      audit(ses.account.userId, "Two-step code failed", `${failures} wrong codes, session ended`, ip);
      return { ok: false, status: 429, error: "Too many wrong codes. Sign in again.", signedOut: true };
    }
    mutate((st) => (st.accounts[ses.account.userId].failedMfa = failures));
    audit(ses.account.userId, "Two-step code failed", "", ip);
    return { ok: false, status: 401, error: "That code is not right.", attemptsLeft: AUTH_POLICY.pinMaxFailures - failures };
  }
  mutate((st) => {
    const a = st.accounts[ses.account.userId];
    a.failedMfa = 0;
    if (a.mfa) a.mfa.lastStep = step;
    if (st.sessions[ses.key]) st.sessions[ses.key].mfa = null;
  });
  audit(ses.account.userId, "Signed in", "Password and two-step code", ip);
  return { ok: true };
}

/** Turns two-step sign-in off for yourself, with a current code. Refused while your group requires it. */
export function turnOffMfa(token: string | undefined, code: string, ip: string): { ok: true } | Failure {
  const ses = sessionOf(token);
  if (!ses || ses.rec.mfa) return { ok: false, status: 401, error: "Sign in to continue." };
  if (!ses.account.mfa) return { ok: true };
  if (orgSecurity(orgOfUser(userById[ses.account.userId])).requireMfa) return { ok: false, status: 403, error: "Your hotel group requires two-step sign-in." };
  if (matchCode(ses.account.mfa.secret, code, Date.now(), ses.account.mfa.lastStep) === null) return { ok: false, status: 401, error: "That code is not right." };
  mutate((st) => delete st.accounts[ses.account.userId].mfa);
  audit(ses.account.userId, "Two-step sign-in turned off", "", ip);
  return { ok: true };
}

/** An admin clears someone's two-step sign-in (a lost phone). Their sessions end; they set it up again at the next sign-in. */
export function resetMfa(targetUserId: string, byUserId: string, ip: string): { ok: true } | Failure {
  const s = load();
  if (!s.accounts[targetUserId]) return { ok: false, status: 403, error: "That person has no account." };
  mutate((st) => {
    delete st.accounts[targetUserId].mfa;
    delete st.accounts[targetUserId].mfaSetup;
    for (const [k, v] of Object.entries(st.sessions)) if (v.userId === targetUserId) delete st.sessions[k];
  });
  audit(targetUserId, "Two-step sign-in reset", `By ${userById[byUserId]?.name ?? byUserId}`, ip);
  if (byUserId !== targetUserId) audit(byUserId, "Reset someone's two-step sign-in", userById[targetUserId]?.name ?? targetUserId, ip);
  return { ok: true };
}

/** For tests: start again from the seed accounts. */
export function resetAuthStore() {
  cache = null;
  save(seed());
}
