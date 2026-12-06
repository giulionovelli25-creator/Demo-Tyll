import type { NextRequest } from "next/server";
import { guard, json, sameOrigin } from "@/lib/server/guard";
import { requestsFor, saveRequest } from "@/lib/server/purchasing";
import { sendApproved } from "@/lib/server/procurement";
import { ensureHeroStory } from "@/lib/server/story";
import { ensureAutoRun } from "@/lib/server/auto-order";
import { allowedProperties } from "@/lib/domain/access";

/** Purchase requests the user may see. */
export async function GET(req: NextRequest) {
  const f = guard(req, { module: "forecast" });
  const g = f.ok ? f : guard(req, { module: "staff", permission: "purchase.receive" });
  if (!g.ok) return f.ok ? g.response : f.response;
  ensureHeroStory();
  // This morning's automatic orders are placed first, so every count of orders agrees with the Predictions card;
  // then fully approved orders go to their suppliers before the list is read.
  for (const p of allowedProperties(g.user)) { ensureAutoRun(p, { waste: [], counts: [], overrides: [], recipes: [], receipts: [] }); sendApproved(p); }
  return json({ requests: requestsFor(g.user) });
}

/** Create or update a draft. */
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return json({ error: "Request refused." }, 403);
  const g = guard(req, { module: "forecast" });
  if (!g.ok) return g.response;
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const r = saveRequest(g.user, body);
  return r.ok ? json({ request: r.request }) : json({ error: r.error }, r.status);
}
