// Settings > Hotel: read by anyone who can open the hotel (the page layer needs its number and date format); changed only
// by the hotel's admins (hotel.settings). Every check is in `lib/server/hotel-local.ts`.
import type { NextRequest } from "next/server";
import { guard, json, sameOrigin } from "@/lib/server/guard";
import { displayFormatsFor, hotelLocalView, saveHotelLocal, timeZonesFor } from "@/lib/server/hotel-local";
import { loadStore } from "@/lib/server/purchasing-store";

export async function GET(req: NextRequest) {
  const g = guard(req);
  if (!g.ok) return g.response;
  const propertyId = req.nextUrl.searchParams.get("propertyId");
  if (!propertyId) return json({ formats: displayFormatsFor(g.user), rates: loadStore().procurement?.rates ?? [], timeZones: timeZonesFor(g.user) });
  const r = hotelLocalView(g.user, propertyId);
  return r.ok ? json(r.view) : json({ error: r.error }, r.status);
}

export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return json({ error: "Request refused." }, 403);
  const g = guard(req, { permission: "hotel.settings" });
  if (!g.ok) return g.response;
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const r = saveHotelLocal(g.user, String(body.propertyId ?? ""), body);
  return r.ok ? json(r.view) : json({ error: r.error }, r.status);
}
