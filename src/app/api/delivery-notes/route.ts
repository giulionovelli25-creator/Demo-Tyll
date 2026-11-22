import type { NextRequest } from "next/server";
import { guard, json, sameOrigin } from "@/lib/server/guard";
import { confirmNote, notesFor, readNote } from "@/lib/server/delivery-notes";
import { ensureHeroStory } from "@/lib/server/story";

/** Delivery notes confirmed, deliveries waiting for one, and the sample notes. */
export async function GET(req: NextRequest) {
  const g = guard(req, { module: "stock" });
  if (!g.ok) return g.response;
  ensureHeroStory();
  const r = notesFor(g.user);
  if (!r.ok) return json({ error: r.error }, r.status);
  const { ok: _ok, ...out } = r;
  void _ok;
  return json(out);
}

/** read (what Tyll reads from a note, nothing saved) and confirm ("Confirm delivery", the person's authorisation). */
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return json({ error: "Request refused." }, 403);
  const g = guard(req, { module: "stock" });
  if (!g.ok) return g.response;
  ensureHeroStory();
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  if (body.action === "read") { const r = readNote(g.user, body); return r.ok ? json({ read: r.read }) : json({ error: r.error }, r.status); }
  if (body.action === "confirm") { const r = confirmNote(g.user, body); return r.ok ? json({ note: r.note, credits: r.credits }) : json({ error: r.error }, r.status); }
  return json({ error: "Unknown action." }, 400);
}
