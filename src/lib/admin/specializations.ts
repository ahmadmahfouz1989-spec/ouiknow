import type { createAdminClient } from "@/lib/supabase/admin";
import { asAttributes } from "@/lib/attributes";
import { recomputeGenericMatchesForProfile } from "@/lib/matching/generic-recompute";
import { forgetSubcategories, subcategoryAttributes } from "@/lib/subcategories";
import { notify } from "@/lib/push";

type Db = ReturnType<typeof createAdminClient>;

/** A subcategory's stored code, from its English name: "Pest control" -> "pest_control". */
export function slugFromName(name: string): string {
  const base = name
    .normalize("NFKD")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 36)
    .replace(/_+$/, "");
  return /^[a-z]/.test(base) && base.length >= 2 ? base : `s_${base || "new"}`.slice(0, 36);
}

/** Adds a subcategory, choosing a code no other in the category has. */
export async function createSubcategory(db: Db, categoryId: string, nameEn: string, nameAr: string) {
  const { data: existing } = await db.from("subcategories").select("slug, sort_order").eq("category_id", categoryId);
  const taken = new Set((existing ?? []).map((s) => s.slug));
  const base = slugFromName(nameEn);
  let slug = base;
  for (let i = 2; taken.has(slug); i++) slug = `${base}_${i}`;
  const sortOrder = Math.max(0, ...(existing ?? []).map((s) => s.sort_order)) + 10;
  const { data, error } = await db
    .from("subcategories")
    .insert({ category_id: categoryId, slug, name_en: nameEn, name_ar: nameAr, sort_order: sortOrder })
    .select("id, slug")
    .single();
  forgetSubcategories();
  if (error) throw error;
  return data;
}

/**
 * The provider who asked gets it on their profile in that category (when
 * they have one), their matches are worked out again, and they're told.
 */
export async function grantSubcategory(db: Db, req: { userId: string; categoryId: string; categorySlug: string; name: string }, subcategorySlug: string) {
  const key = subcategoryAttributes(req.categorySlug).provider;
  const { data: profile } = await db
    .from("generic_profiles")
    .select("id, attributes")
    .eq("user_id", req.userId)
    .eq("category_id", req.categoryId)
    .eq("role", "provider")
    .maybeSingle();
  if (profile) {
    const attributes = asAttributes(profile.attributes);
    const current = Array.isArray(attributes[key]) ? (attributes[key] as unknown[]).map(String) : [];
    if (!current.includes(subcategorySlug)) {
      await db
        .from("generic_profiles")
        .update({ attributes: { ...attributes, [key]: [...current, subcategorySlug] } as never })
        .eq("id", profile.id);
      await recomputeGenericMatchesForProfile(profile.id);
    }
  }
  await notify({ user_id: req.userId, type: "specialization_approved", payload: { category_slug: req.categorySlug, name: req.name } });
}
