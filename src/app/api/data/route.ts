import type { NextRequest } from "next/server";
import { audit } from "@/lib/server/auth";
import { clientIp, guard, json } from "@/lib/server/guard";
import { snapshotFor } from "@/lib/server/snapshot";
import { ensureDeliveryStory } from "@/lib/server/late-delivery";
import { ensureExpiryStory } from "@/lib/server/expiry";
import { ensureStockTakeStory } from "@/lib/server/stocktake";
import { allowedProperties } from "@/lib/domain/access";

/** The records the signed-in user may see, filtered on the server. Management roles need a recent PIN unlock. */
export async function GET(req: NextRequest) {
  const g = guard(req);
  if (!g.ok) return g.response;
  audit(g.user.id, "Data loaded", "", clientIp(req));
  // The day's story records (tonight's Wagyu, the expiring batches, the stock take's lamb tray) are in place before the first figures are worked out, so the first
  // page a visitor sees shows the same totals as every page after it.
  ensureDeliveryStory();
  for (const p of allowedProperties(g.user)) { ensureExpiryStory(p); ensureStockTakeStory(p); }
  return json(snapshotFor(g.user));
}
