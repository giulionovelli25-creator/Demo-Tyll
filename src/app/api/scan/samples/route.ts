import type { NextRequest } from "next/server";
import type { ScanKind } from "@/lib/adapters";
import { guard, json } from "@/lib/server/guard";
import { SAMPLES, WRONG_DOCUMENT } from "@/lib/server/scan/samples";

/** The sample photos for one kind of capture: the real ones first, then the photos with a problem (blurred, torn, wrong). */
export async function GET(req: NextRequest) {
  const g = guard(req, {});
  if (!g.ok) return g.response;
  const kind = req.nextUrl.searchParams.get("kind") as ScanKind | null;
  const list = SAMPLES.filter((s) => s.kind === kind).map((s) => ({ id: s.id, title: s.title, image: `/api/scan/sample/${s.id}`, problem: !!s.problem }));
  const wrong = kind === "requisition" || kind === "menu" || kind === "recipe" ? [{ id: WRONG_DOCUMENT.id, title: WRONG_DOCUMENT.title, image: WRONG_DOCUMENT.image, problem: true }] : [];
  return json({ samples: [...list, ...wrong] });
}
