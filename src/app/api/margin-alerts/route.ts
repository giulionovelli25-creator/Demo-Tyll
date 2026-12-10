import type { NextRequest } from "next/server";
import { guard, json, sameOrigin } from "@/lib/server/guard";
import { decideMarginAlert, marginAlertsFor, saveThreshold } from "@/lib/server/margin";
import { allowedProperties } from "@/lib/domain/access";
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
  if (body.action === "threshold") {
    // The hotel on screen, when one is named; never one outside the person's access.
    if (body.propertyId !== undefined && !allowedProperties(g.user).includes(String(body.propertyId))) return json({ error: "This hotel is outside your access." }, 403);
    const r = saveThreshold(g.user, body, body.propertyId === undefined ? undefined : String(body.propertyId)); return r.ok ? json({ threshold: r.threshold }) : json({ error: r.error }, r.status); }
  const r = decideMarginAlert(g.user, body);
  return r.ok ? json({ alert: r.alert }) : json({ error: r.error }, r.status);
}
