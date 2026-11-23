import type { NextRequest } from "next/server";
import type { ScanKind } from "@/lib/adapters";
import { can } from "@/lib/domain/access";
import { guard, json, sameOrigin } from "@/lib/server/guard";
import { scanProvider } from "@/lib/server/scan/demo-provider";
import { sampleById } from "@/lib/server/scan/samples";

/** Reads one receiving photo (scale, damaged goods, label) through the ScanProvider. Saves nothing: the person checks the
 * values, and they are recorded with Confirm delivery. */
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return json({ error: "Request refused." }, 403);
  const g = guard(req, { module: "stock" });
  if (!g.ok) return g.response;
  if (!can(g.user, "purchase.receive")) return json({ error: "The storekeeper or purchasing records deliveries." }, 403);
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const kind = String(body.kind ?? "") as ScanKind;
  if (!["scale", "damage", "label"].includes(kind)) return json({ error: "Unknown photo." }, 400);
  const uploaded = body.uploaded === true;
  const id = String(uploaded ? body.fallbackSampleId ?? "" : body.sampleId ?? "");
  if (sampleById(id)?.kind !== kind) return json({ error: "Choose a sample photo." }, 404);
  const res = await scanProvider().read(kind, uploaded ? { uploaded: true, fallbackSampleId: id } : { sampleId: id });
  return json({ result: res });
}
