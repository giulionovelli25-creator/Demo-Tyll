import type { NextRequest } from "next/server";
import { guard, json } from "@/lib/server/guard";
import { sampleById } from "@/lib/server/scan/samples";

/** One sample photo, drawn for today's business date. Loaded only when a capture drawer shows it. */
export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const g = guard(req, {});
  if (!g.ok) return g.response;
  const { id } = await ctx.params;
  const s = sampleById(id.replace(/\.svg$/, ""));
  if (!s) return json({ error: "No such sample." }, 404);
  return new Response(s.svg(), { headers: { "content-type": "image/svg+xml; charset=utf-8", "cache-control": "private, max-age=3600" } });
}
