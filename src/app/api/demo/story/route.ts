import type { NextRequest } from "next/server";
import { guard, json, sameOrigin } from "@/lib/server/guard";
import { publicDemo } from "@/lib/server/auth";
import { can } from "@/lib/domain/access";
import { resetHeroStory } from "@/lib/server/story";

/** "Reset this story": the WhatsApp, delivery note and margin story only. Any public demo visitor resets their own copy. */
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return json({ error: "Request refused." }, 403);
  const g = guard(req, {});
  if (!g.ok) return g.response;
  if (!publicDemo() && !can(g.user, "settings.reset")) return json({ error: "Your role cannot reset demo data." }, 403);
  resetHeroStory();
  return json({ ok: true });
}
