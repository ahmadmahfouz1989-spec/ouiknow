import { NextResponse } from "next/server";
import type { Database } from "@/lib/supabase/database.types";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireActiveUser } from "@/lib/session";
import { districtById } from "@/lib/region-places";
import { refreshUserSearchText } from "@/lib/search-text";
import { REGION_COOKIE, REGION_INIT_COOKIE } from "@/lib/region";

// Each part on its own: sign-up sends name, area and offers; the welcome
// question sends the answer; the small pop-up sends only an area.
const bodySchema = z.object({
  fullName: z.string().trim().min(2).max(80).optional(),
  areaId: z.string().uuid().optional(),
  offers: z.boolean().optional(),
  intent: z.enum(["need", "offer"]).optional(),
  // The app's language: notifications and emails follow it.
  language: z.enum(["en", "ar"]).optional(),
});

/**
 * Finishing sign-up: the name, the area (a district from the list), whether
 * they want offers and news, and "what brings you here?". The area also
 * becomes Home's area on this device, so Home opens on it.
 */
export async function PATCH(request: Request) {
  const supabase = await createClient();
  const user = await requireActiveUser(supabase);
  if (!user) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid", field: parsed.error.issues[0]?.path[0] }, { status: 400 });
  const v = parsed.data;

  const district = v.areaId ? await districtById(v.areaId) : null;
  if (v.areaId && !district) return NextResponse.json({ error: "invalid", field: "areaId" }, { status: 400 });

  const db = createAdminClient();
  const { data: before } = await db.from("users").select("full_name, intent, offers_opt_in").eq("id", user.id).single();
  const now = new Date().toISOString();
  const change: Database["public"]["Tables"]["users"]["Update"] = {};
  if (v.fullName && v.fullName !== before?.full_name) change.full_name = v.fullName;
  if (district) change.area_id = district.id;
  if (v.language) change.preferred_language = v.language;
  if (v.offers !== undefined && v.offers !== before?.offers_opt_in) {
    change.offers_opt_in = v.offers;
    change.offers_opt_in_at = now;
  }
  // A later "I offer a service" (from the account page) records that they
  // do; "Back, I need a service" undoes a mis-tap, unless they've already
  // made a provider profile.
  const { count: offering } =
    v.intent === "need" && before?.intent === "offer"
      ? await db.from("generic_profiles").select("id", { count: "exact", head: true }).eq("user_id", user.id).eq("role", "provider").neq("status", "draft")
      : { count: 0 };
  if (v.intent && v.intent !== before?.intent && (!before?.intent || v.intent === "offer" || !offering)) {
    change.intent = v.intent;
    change.intent_at = now;
  }
  if (Object.keys(change).length) {
    const { error } = await db.from("users").update(change).eq("id", user.id);
    if (error) return NextResponse.json({ error: "failed" }, { status: 500 });
    if (change.full_name) await refreshUserSearchText(user.id);
  }

  const response = NextResponse.json({ ok: true });
  if (district) {
    const cookie = { maxAge: 31_536_000, path: "/", sameSite: "lax" as const };
    response.cookies.set(REGION_COOKIE, district.id, cookie);
    response.cookies.set(REGION_INIT_COOKIE, "1", cookie);
  }
  return response;
}
