import type { NextRequest } from "next/server";
import { guard, json, sameOrigin } from "@/lib/server/guard";
import { confirmNote, creditsFor, notesFor, readNote, saveTolerance } from "@/lib/server/delivery-notes";
import { allowedProperties } from "@/lib/domain/access";
import { ensureHeroStory } from "@/lib/server/story";

/** Delivery notes confirmed, deliveries waiting for one, the sample notes, and the credit requests with the found,
 * recovered and being chased line: one request for the whole Deliveries page. */
export async function GET(req: NextRequest) {
  const g = guard(req, { module: "stock" });
  if (!g.ok) return g.response;
  ensureHeroStory();
  const r = notesFor(g.user);
  if (!r.ok) return json({ error: r.error }, r.status);
  const { ok: _ok, ...out } = r;
  void _ok;
  const c = creditsFor(g.user);
  return json({ ...out, credits: c.ok ? { credits: c.credits, totals: c.totals, mayChase: c.mayChase, currency: c.currency } : null });
}

/** read (what Tyll reads from a note, nothing saved) and confirm ("Confirm delivery", the person's authorisation). */
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return json({ error: "Request refused." }, 403);
  const g = guard(req, { module: "stock" });
  if (!g.ok) return g.response;
  ensureHeroStory();
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  if (body.action === "read") { const r = readNote(g.user, body); return r.ok ? json({ read: r.read }) : json({ error: r.error }, r.status); }
  if (body.action === "tolerance") {
    if (body.propertyId !== undefined && !allowedProperties(g.user).includes(String(body.propertyId))) return json({ error: "This hotel is outside your access." }, 403);
    const r = saveTolerance(g.user, body, body.propertyId === undefined ? undefined : String(body.propertyId)); return r.ok ? json({ tolerance: r.tolerance }) : json({ error: r.error }, r.status); }
  if (body.action === "confirm") { const r = confirmNote(g.user, body); return r.ok ? json({ note: r.note, credits: r.credits }) : json({ error: r.error }, r.status); }
  return json({ error: "Unknown action." }, 400);
}
