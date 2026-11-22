import type { NextRequest } from "next/server";
import { guard, json, sameOrigin } from "@/lib/server/guard";
import { decideMarginAlert, marginAlertsFor, saveThreshold } from "@/lib/server/margin";
import { ensureHeroStory } from "@/lib/server/story";

/** Margin alerts with their options and the effect of each. */
export async function GET(req: NextRequest) {
  const g = guard(req, { module: "stock" });
  if (!g.ok) return g.response;
  ensureHeroStory();
  const r = marginAlertsFor(g.user);
  if (!r.ok) return json({ error: r.error }, r.status);
  const { ok: _ok, ...out } = r;
  void _ok;
  return json(out);
}

/** decide (the F&B director records the decision) or threshold. */
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return json({ error: "Request refused." }, 403);
  const g = guard(req, { module: "stock" });
  if (!g.ok) return g.response;
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  if (body.action === "threshold") { const r = saveThreshold(g.user, body); return r.ok ? json({ threshold: r.threshold }) : json({ error: r.error }, r.status); }
  const r = decideMarginAlert(g.user, body);
  return r.ok ? json({ alert: r.alert }) : json({ error: r.error }, r.status);
}
