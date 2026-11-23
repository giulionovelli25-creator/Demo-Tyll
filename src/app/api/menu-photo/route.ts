import type { NextRequest } from "next/server";
import { guard, json, sameOrigin } from "@/lib/server/guard";
import { applyMenu, readMenu } from "@/lib/server/menu-photo";
import { ensurePhotoStories } from "@/lib/server/photo-stories";

/** read (what differs between the photographed menu and Tyll's, nothing saved) and apply ("Apply changes"). */
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return json({ error: "Request refused." }, 403);
  const g = guard(req, { module: "stock" });
  if (!g.ok) return g.response;
  await ensurePhotoStories();
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const send = (r: { ok: true } | { ok: false; status: number; error: string }) => { if (!r.ok) return json({ error: r.error }, r.status); const { ok: _ok, ...out } = r as { ok: true } & Record<string, unknown>; void _ok; return json(out); };
  if (body.action === "read") return send(await readMenu(g.user, body));
  if (body.action === "apply") return send(await applyMenu(g.user, body));
  return json({ error: "Unknown action." }, 400);
}
