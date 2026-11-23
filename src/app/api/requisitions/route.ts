import type { NextRequest } from "next/server";
import { guard, json, sameOrigin } from "@/lib/server/guard";
import { confirmSlip, issueRequisition, readSlip, receiveRequisition, requestInApp, requisitionsFor } from "@/lib/server/requisitions";
import { ensurePhotoStories } from "@/lib/server/photo-stories";

/** Requisitions and transfers the person may see, this week's charge per outlet, and the leakage checks. */
export async function GET(req: NextRequest) {
  const g = guard(req, { module: "stock" });
  if (!g.ok) return g.response;
  await ensurePhotoStories();
  const r = requisitionsFor(g.user);
  if (!r.ok) return json({ error: r.error }, r.status);
  const { ok: _ok, ...out } = r;
  void _ok;
  return json(out);
}

/** read (a slip photo, nothing saved), confirm (the slip becomes a requisition, issued now if the storekeeper says so),
 * request (raised in Tyll), issue, receive. */
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return json({ error: "Request refused." }, 403);
  const g = guard(req, { module: "stock" });
  if (!g.ok) return g.response;
  await ensurePhotoStories();
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const send = (r: { ok: true } | { ok: false; status: number; error: string }) => { if (!r.ok) return json({ error: r.error }, r.status); const { ok: _ok, ...out } = r as { ok: true } & Record<string, unknown>; void _ok; return json(out); };
  if (body.action === "read") return send(await readSlip(g.user, body));
  if (body.action === "confirm") return send(await confirmSlip(g.user, body));
  if (body.action === "request") return send(requestInApp(g.user, body));
  if (body.action === "issue") return send(issueRequisition(g.user, body));
  if (body.action === "receive") return send(receiveRequisition(g.user, body));
  return json({ error: "Unknown action." }, 400);
}
