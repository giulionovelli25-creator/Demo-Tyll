import type { NextRequest } from "next/server";
import { guard, json, sameOrigin } from "@/lib/server/guard";
import { confirmCrate, readCrate } from "@/lib/server/empties-photo";
import { ensurePhotoStories } from "@/lib/server/photo-stories";

/** read (a crate of empties counted by label against the till, nothing saved) and confirm (the counts become that shift's bottles). */
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return json({ error: "Request refused." }, 403);
  // Bar staff photograph the crate from the staff app too: the permission is checked inside, not the page.
  const g = guard(req, {});
  if (!g.ok) return g.response;
  await ensurePhotoStories();
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const send = (r: { ok: true } | { ok: false; status: number; error: string }) => { if (!r.ok) return json({ error: r.error }, r.status); const { ok: _ok, ...out } = r as { ok: true } & Record<string, unknown>; void _ok; return json(out); };
  if (body.action === "read") return send(await readCrate(g.user, body));
  if (body.action === "confirm") return send(await confirmCrate(g.user, body));
  return json({ error: "Unknown action." }, 400);
}
