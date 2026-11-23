import type { NextRequest } from "next/server";
import { guard, json, sameOrigin } from "@/lib/server/guard";
import { publicDemo } from "@/lib/server/auth";
import { can } from "@/lib/domain/access";
import { resetHeroStory } from "@/lib/server/story";
import { PHOTO_STORIES, resetPhotoStory, type PhotoStory } from "@/lib/server/photo-stories";

/** "Reset this story": the WhatsApp, delivery note and margin story, or one photo story, only. Any public demo visitor resets their own copy. */
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return json({ error: "Request refused." }, 403);
  const g = guard(req, {});
  if (!g.ok) return g.response;
  if (!publicDemo() && !can(g.user, "settings.reset")) return json({ error: "Your role cannot reset demo data." }, 403);
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  // A photo story resets on its own; "all-photo" resets the five photo stories (the Photo tour starts from it).
  if (body.story === "all-photo") { for (const s of PHOTO_STORIES) await resetPhotoStory(s); return json({ ok: true }); }
  if (typeof body.story === "string" && body.story !== "hero") {
    if (!(PHOTO_STORIES as readonly string[]).includes(body.story)) return json({ error: "Unknown story." }, 400);
    await resetPhotoStory(body.story as PhotoStory);
    return json({ ok: true });
  }
  resetHeroStory();
  return json({ ok: true });
}
