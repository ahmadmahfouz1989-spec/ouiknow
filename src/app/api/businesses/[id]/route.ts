import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireActiveUser } from "@/lib/session";
import { containsContactInfo } from "@/lib/content-filter";
import { refreshUserSearchText } from "@/lib/search-text";

const optionalText = (max: number) => z.string().trim().max(max).optional().nullable();

const bodySchema = z.object({
  name: z.string().trim().min(2, "Enter the name").max(80),
  logoUrl: z.string().url().max(500).nullable().optional(),
  description: optionalText(2000),
  website: z
    .string()
    .trim()
    .max(200)
    .optional()
    .nullable()
    .transform((v) => (v ? (/^https?:\/\//i.test(v) ? v : `https://${v}`) : null))
    .refine((v) => v === null || /^https?:\/\/[^\s.]+\.[^\s]+$/i.test(v), "Enter a website address"),
  instagram: optionalText(200),
  facebook: optionalText(200),
  districtId: z.string().uuid().nullable().optional(),
  areaId: z.string().uuid().nullable().optional(),
  address: optionalText(160),
});

/**
 * The owner edits their business page. Phone numbers stay private (chat
 * and calls only), so the description and address can't carry one; the
 * website and Instagram/Facebook are shown. A new name renames the
 * business's services too.
 */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const supabase = await createClient();
  const user = await requireActiveUser(supabase);
  if (!user) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  const { id } = await params;
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return NextResponse.json({ error: issue?.message ?? "Check the details", field: issue?.path[0] }, { status: 400 });
  }
  const v = parsed.data;
  for (const field of ["description", "address"] as const) {
    if (v[field] && containsContactInfo(v[field]!)) {
      return NextResponse.json({ error: "No phone numbers here: customers reach you through ouiKnow", field, code: "contact" }, { status: 400 });
    }
  }

  const db = createAdminClient();
  const { data: business } = await db.from("businesses").select("id, owner_user_id, name").eq("id", id).maybeSingle();
  if (!business || business.owner_user_id !== user.id) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const prefix = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/generic-photos/${user.id}/`;
  if (v.logoUrl && !v.logoUrl.startsWith(prefix)) return NextResponse.json({ error: "Upload the logo again", field: "logoUrl" }, { status: 400 });

  let districtId = v.districtId ?? null;
  let areaId = v.areaId ?? null;
  if (districtId || areaId) {
    const { data: places } = await db.from("locations").select("id, level, parent_location_id").in("id", [districtId, areaId].filter((x): x is string => !!x));
    const district = places?.find((l) => l.id === districtId && l.level === "district");
    const area = places?.find((l) => l.id === areaId);
    if (!district) districtId = null;
    if (!area || area.level !== "area" || area.parent_location_id !== districtId) areaId = null;
  }

  const { error } = await db
    .from("businesses")
    .update({
      name: v.name,
      ...(v.logoUrl !== undefined && { logo_url: v.logoUrl }),
      description: v.description || null,
      website: v.website,
      instagram: v.instagram || null,
      facebook: v.facebook || null,
      district_id: districtId,
      area_id: areaId,
      address: v.address || null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  if (v.name !== business.name) {
    await db.from("generic_profiles").update({ full_name: v.name }).eq("business_id", id);
    await refreshUserSearchText(user.id);
  }
  if (v.logoUrl !== undefined) {
    await db.from("generic_profiles").update({ profile_photo_url: v.logoUrl }).eq("business_id", id);
  }
  return NextResponse.json({ ok: true });
}
