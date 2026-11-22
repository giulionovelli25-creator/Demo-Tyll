import type { NextRequest } from "next/server";
import { guard, json, sameOrigin } from "@/lib/server/guard";
import { creditAction, creditsFor } from "@/lib/server/delivery-notes";
import { ensureHeroStory } from "@/lib/server/story";

/** Credit requests from delivery notes, with the found, recovered and being chased line. */
export async function GET(req: NextRequest) {
  const g = guard(req, { module: "stock" });
  if (!g.ok) return g.response;
  ensureHeroStory();
  const r = creditsFor(g.user);
  if (!r.ok) return json({ error: r.error }, r.status);
  const { ok: _ok, ...out } = r;
  void _ok;
  return json(out);
}

/** stop, resume, credited or written_off. */
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return json({ error: "Request refused." }, 403);
  const g = guard(req, { module: "stock" });
  if (!g.ok) return g.response;
  const r = creditAction(g.user, (await req.json().catch(() => ({}))) as Record<string, unknown>);
  return r.ok ? json({ credit: r.credit }) : json({ error: r.error }, r.status);
}
