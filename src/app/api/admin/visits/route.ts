import type { NextRequest } from "next/server";
import { adminKeySet, adminWho, githubSet } from "@/lib/server/admin";
import { json, sameOrigin } from "@/lib/server/guard";
import { markTeamBrowser, markVisitor, visitReport, visitsCsv } from "@/lib/server/visits";

/** The Tyll team's view of demo visits. CSV with ?format=csv. */
export async function GET(req: NextRequest) {
  const who = adminWho(req);
  if (!who) return json({ error: githubSet() || adminKeySet() ? "Sign in to see demo visits." : "Open this page on the computer running Tyll, or set up GitHub sign-in or an admin key.", needsKey: adminKeySet(), github: githubSet() }, 401);
  const days = Math.min(90, Math.max(1, Number(req.nextUrl.searchParams.get("days")) || 7));
  const everyone = req.nextUrl.searchParams.get("everyone") === "1";
  if (req.nextUrl.searchParams.get("format") === "csv") {
    return new Response(visitsCsv(days, new Date(), everyone), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="tyll-demo-visits-${days}d${everyone ? "-everyone" : ""}.csv"`, "Cache-Control": "no-store" } });
  }
  return json({ ...visitReport(days, new Date(), everyone), who });
}

/** The team's own browser ({ me: visitorId }), or a visitor marked as the team or a test ({ n, internal }). */
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return json({ error: "Request refused." }, 403);
  if (!adminWho(req)) return json({ error: "Sign in to see demo visits." }, 401);
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const r = "me" in body ? markTeamBrowser(body.me) : markVisitor(body.n, body.internal);
  return r.ok ? json(r) : json({ error: r.error }, r.status);
}
