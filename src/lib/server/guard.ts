// Request helpers shared by every API route.
import { NextResponse, type NextRequest } from "next/server";
import { can, canOpen, type ModuleId, type Permission } from "../domain/access";
import type { User } from "../types";
import { SESSION_COOKIE, publicDemo, resolveSession, type SessionView } from "./auth";
import { WORKSPACE_COOKIE, enterWorkspace } from "./workspace";
import { enterOrg } from "./tenant";
import { orgOfUser } from "../domain/orgs";

/** Puts the rest of the request in the visitor's own demo workspace (public demo only), before any record is read. */
export const enterWorkspaceOf = (req: NextRequest) => enterWorkspace(req.cookies.get(WORKSPACE_COOKIE)?.value, publicDemo());

export const clientIp = (req: NextRequest) => req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";

export const json = (body: unknown, status = 200, headers?: Record<string, string>) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "no-store", ...headers } });

/** Rejects cross-site form posts: state-changing requests must come from this origin as JSON. */
export function sameOrigin(req: NextRequest): boolean {
  const origin = req.headers.get("origin");
  const host = req.headers.get("host");
  if (origin && host && new URL(origin).host !== host) return false;
  return (req.headers.get("content-type") ?? "").includes("application/json");
}

type Guarded = { ok: true; user: User; view: SessionView; token: string } | { ok: false; response: NextResponse };

/**
 * Every protected route starts here. Checks, in order: a live session, a recent PIN unlock
 * for management roles, then the module or permission the route needs. With a live session, the rest of the request
 * works on the person's own hotel group (`tenant.ts`), so it can only ever read and write that group's records.
 */
export function guard(req: NextRequest, need: { pin?: boolean; module?: ModuleId; permission?: Permission } = {}): Guarded {
  enterWorkspaceOf(req);
  const token = req.cookies.get(SESSION_COOKIE)?.value;
  const view = resolveSession(token, { touch: true, pinActivity: need.pin !== false });
  if (!token || !view) return { ok: false, response: json({ error: "Sign in to continue." }, 401) };
  enterOrg(orgOfUser(view.user));
  // Two-step sign-in still to do: the session opens nothing until it is done.
  if (view.mfa) return { ok: false, response: json({ error: view.mfa === "code" ? "Enter the code from your authenticator app." : "Set up two-step sign-in to continue.", mfa: view.mfa }, 423) };
  if (need.pin !== false && view.pinRequired && !view.pinUnlocked) return { ok: false, response: json({ error: "Enter your PIN to continue.", locked: true }, 423) };
  if (need.module && !canOpen(view.user, need.module)) return { ok: false, response: json({ error: "Your role cannot open this." }, 403) };
  if (need.permission && !can(view.user, need.permission)) return { ok: false, response: json({ error: "Your role cannot do this." }, 403) };
  return { ok: true, user: view.user, view, token };
}

export const sessionCookie = (token: string) => ({
  name: SESSION_COOKIE,
  value: token,
  httpOnly: true,
  sameSite: "lax" as const,
  // The local link runs a production build over plain http, where a browser may refuse a secure cookie.
  secure: process.env.NODE_ENV === "production" && process.env.TYLL_LOCAL_HTTP !== "on",
  path: "/",
});
