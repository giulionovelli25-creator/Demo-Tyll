// Two-step sign-in with an authenticator app: set it up, confirm it, enter the code after the password, or turn it off.
import type { NextRequest } from "next/server";
import { SESSION_COOKIE, confirmMfaSetup, mfaOf, publicDemo, startMfaSetup, turnOffMfa, verifyMfa } from "@/lib/server/auth";
import { clientIp, guard, json, sameOrigin } from "@/lib/server/guard";

/** Your own two-step sign-in, for Settings. */
export async function GET(req: NextRequest) {
  const g = guard(req, {});
  if (!g.ok) return g.response;
  return json({ ...mfaOf(g.user.id), publicDemo: publicDemo() });
}

export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return json({ error: "Request refused." }, 403);
  if (publicDemo()) return json({ error: "The public demo opens without sign-in, so it has no two-step sign-in." }, 403);
  const body = (await req.json().catch(() => ({}))) as { action?: unknown; code?: unknown };
  const token = req.cookies.get(SESSION_COOKIE)?.value;
  const code = typeof body.code === "string" ? body.code.slice(0, 12) : "";
  const ip = clientIp(req);
  const r =
    body.action === "setup" ? startMfaSetup(token)
    : body.action === "confirm" ? confirmMfaSetup(token, code, ip)
    : body.action === "verify" ? verifyMfa(token, code, ip)
    : body.action === "off" ? turnOffMfa(token, code, ip)
    : null;
  if (!r) return json({ error: "Unknown request." }, 400);
  if (r.ok) return json(r);
  const res = json({ error: r.error, attemptsLeft: r.attemptsLeft, signedOut: "signedOut" in r ? r.signedOut : undefined }, r.status);
  if ("signedOut" in r && r.signedOut) res.cookies.delete(SESSION_COOKIE);
  return res;
}
