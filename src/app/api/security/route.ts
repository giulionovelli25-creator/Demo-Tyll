// Settings > Security: read by admins (settings.audit); changed only by the group's owner or general manager (security.manage).
import type { NextRequest } from "next/server";
import { can } from "@/lib/domain/access";
import { orgOfUserId } from "@/lib/domain/orgs";
import { publicDemo, resetMfa, setRequireMfa } from "@/lib/server/auth";
import { clientIp, guard, json, sameOrigin } from "@/lib/server/guard";
import { securityView } from "@/lib/server/security";
import { currentOrg } from "@/lib/server/tenant";

/**
 * Whether the page reached the server encrypted. A hosted install sits behind a proxy that ends HTTPS and passes the
 * request on, so the proxy's standard headers count: X-Forwarded-Proto (Vercel, Render, Railway, Fly, Heroku, Cloudflare,
 * nginx), the standard Forwarded header and X-Forwarded-Ssl. Shown on screen only; it grants nothing.
 */
const overHttps = (req: NextRequest) => {
  if (req.nextUrl.protocol === "https:") return true;
  if (req.headers.get("x-forwarded-proto")?.split(",")[0].trim().toLowerCase() === "https") return true;
  if (/(^|[;,\s])proto=\"?https\"?/i.test(req.headers.get("forwarded") ?? "")) return true;
  return req.headers.get("x-forwarded-ssl")?.toLowerCase() === "on";
};

export async function GET(req: NextRequest) {
  const g = guard(req, { permission: "settings.audit" });
  if (!g.ok) return g.response;
  return json(securityView(g.user, overHttps(req), can(g.user, "security.manage")));
}

export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return json({ error: "Request refused." }, 403);
  const g = guard(req, { permission: "security.manage" });
  if (!g.ok) return g.response;
  // The public demo opens without passwords, so there is no sign-in for these rules to act on.
  if (publicDemo()) return json({ error: "The public demo opens without sign-in. Try this on the sign-in version." }, 403);
  const body = (await req.json().catch(() => ({}))) as { action?: unknown; on?: unknown; userId?: unknown };
  if (body.action === "require" && typeof body.on === "boolean") {
    setRequireMfa(currentOrg(), body.on, g.user.id, clientIp(req));
    return json({ ok: true });
  }
  if (body.action === "reset" && typeof body.userId === "string") {
    // Only people of the admin's own group: an id from another group is answered as if it did not exist.
    if (orgOfUserId(body.userId) !== currentOrg()) return json({ error: "That person has no account." }, 404);
    const r = resetMfa(body.userId, g.user.id, clientIp(req));
    return r.ok ? json({ ok: true }) : json({ error: r.error }, r.status);
  }
  return json({ error: "Unknown request." }, 400);
}
