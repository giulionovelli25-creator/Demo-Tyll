import type { NextRequest } from "next/server";
import { guard, json, sameOrigin } from "@/lib/server/guard";
import { acceptRecipe, readRecipe } from "@/lib/server/recipe-photo";
import { ensurePhotoStories } from "@/lib/server/photo-stories";

/** read (a recipe card, matched and costed, nothing saved) and accept (the chef accepts the recipe). */
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return json({ error: "Request refused." }, 403);
  const g = guard(req, { module: "stock" });
  if (!g.ok) return g.response;
  await ensurePhotoStories();
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const send = (r: { ok: true } | { ok: false; status: number; error: string }) => { if (!r.ok) return json({ error: r.error }, r.status); const { ok: _ok, ...out } = r as { ok: true } & Record<string, unknown>; void _ok; return json(out); };
  if (body.action === "read") return send(await readRecipe(g.user, body));
  if (body.action === "accept") return send(await acceptRecipe(g.user, body));
  return json({ error: "Unknown action." }, 400);
}
