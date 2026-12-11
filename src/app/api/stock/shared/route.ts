import type { NextRequest } from "next/server";
import { guard, json } from "@/lib/server/guard";
import { sharedFor } from "@/lib/server/stock-log";
import { ensureDeliveryStory } from "@/lib/server/late-delivery";
import { ensureExpiryStory } from "@/lib/server/expiry";
import { ensureStockTakeStory } from "@/lib/server/stocktake";
import { allowedProperties } from "@/lib/domain/access";

/** Waste, corrections and counts saved on the server that this user may see. */
export async function GET(req: NextRequest) {
  const g = guard(req, {});
  if (!g.ok) return g.response;
  // The day's story entries (tonight's spoiled Wagyu, the stock take's lamb tray) are in place before the first answer, as on /api/data.
  ensureDeliveryStory();
  for (const p of allowedProperties(g.user)) { ensureExpiryStory(p); ensureStockTakeStory(p); }
  return json(sharedFor(g.user));
}
