import type { NextRequest } from "next/server";
import { guard, json } from "@/lib/server/guard";
import { groupRollout } from "@/lib/server/group";

/** Hotels: each hotel's rollout and use, for the regional manager only (checked in `groupRollout`). */
export async function GET(req: NextRequest) {
  const g = guard(req, { module: "overview" });
  if (!g.ok) return g.response;
  const r = groupRollout(g.user);
  return r.ok ? json({ hotels: r.hotels }) : json({ error: r.error }, r.status);
}
