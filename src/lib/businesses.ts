import type { createAdminClient } from "@/lib/supabase/admin";
import { isBusinessType } from "@/lib/business-profile";
import { asAttributes } from "@/lib/attributes";

type Db = ReturnType<typeof createAdminClient>;

/**
 * Business and organization pages (/b/[id]). A provider profile offered
 * as a company or organization belongs to its owner's business of that
 * name, made on first save: one page gathers every service it offers.
 */
export const businessHref = (id: string) => `/b/${id}`;

export function businessKind(providerType: unknown): "company" | "organization" {
  return providerType === "organization" ? "organization" : "company";
}

/** Links a saved provider profile to its business (making the business the first time), or unlinks a person's own. */
export async function syncProfileBusiness(db: Db, profile: { id: string; user_id: string; full_name: string; attributes: unknown; profile_photo_url?: string | null }) {
  const a = asAttributes(profile.attributes as never);
  if (!isBusinessType(a.providerType)) {
    await db.from("generic_profiles").update({ business_id: null }).eq("id", profile.id).not("business_id", "is", null);
    return null;
  }
  const name = profile.full_name.trim();
  const { data: owned } = await db.from("businesses").select("id, name").eq("owner_user_id", profile.user_id);
  let business = (owned ?? []).find((b) => b.name.trim().toLowerCase() === name.toLowerCase()) ?? null;
  for (let attempt = 0; !business && attempt < 2; attempt++) {
    const { data, error } = await db
      .from("businesses")
      .insert({
        owner_user_id: profile.user_id,
        kind: businessKind(a.providerType),
        name,
        logo_url: profile.profile_photo_url ?? null,
        description: typeof a.shortIntro === "string" && a.shortIntro.trim() ? a.shortIntro.trim().slice(0, 2000) : null,
        district_id: typeof a.districtId === "string" ? a.districtId : null,
        area_id: typeof a.areaId === "string" ? a.areaId : null,
      })
      .select("id, name")
      .single();
    if (error?.code === "23505") {
      // Another save made it a moment ago: use that one.
      const { data: again } = await db.from("businesses").select("id, name").eq("owner_user_id", profile.user_id).ilike("name", name.replace(/[%_\\]/g, "\\$&")).maybeSingle();
      business = again;
      continue;
    }
    if (error) throw error;
    business = data;
    await db.from("business_members").insert({ business_id: data.id, user_id: profile.user_id, role: "owner" });
  }
  if (!business) throw new Error("business not found or created");
  await db.from("generic_profiles").update({ business_id: business.id }).eq("id", profile.id);
  return business.id;
}

export type BusinessPage = {
  id: string;
  kind: "company" | "organization";
  name: string;
  logoUrl: string | null;
  description: string | null;
  website: string | null;
  instagram: string | null;
  facebook: string | null;
  address: string | null;
  place: { name_en: string; name_ar: string } | null;
  districtId: string | null;
  areaId: string | null;
  ownerUserId: string;
  services: {
    profileId: string;
    category: { slug: string; name_en: string; name_ar: string };
    codes: string[];
    yearsExperience: number | null;
  }[];
  photos: { url: string; caption: string | null; profileId: string }[];
};

/** Everything the page shows; only live (approved, active) services and their work. Null for a missing business or a suspended owner. */
export async function loadBusinessPage(db: Db, id: string): Promise<BusinessPage | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const { data: b } = await db.from("businesses").select("*").eq("id", id).maybeSingle();
  if (!b) return null;
  const [{ data: owner }, { data: profiles }, { data: places }] = await Promise.all([
    db.from("users").select("status").eq("id", b.owner_user_id).maybeSingle(),
    db
      .from("generic_profiles")
      .select("id, attributes, categories(slug, name_en, name_ar, status)")
      .eq("business_id", id)
      .eq("role", "provider")
      .eq("status", "active")
      .eq("moderation_status", "approved"),
    db.from("locations").select("id, name_en, name_ar").in("id", [b.area_id, b.district_id].filter((v): v is string => !!v)),
  ]);
  if (!owner || owner.status === "suspended") return null;
  const services = (profiles ?? [])
    .filter((p) => p.categories && p.categories.status === "live")
    .map((p) => {
      const a = asAttributes(p.attributes);
      const codes = [a.subcategories, a.trades, a.cleaningServices, a.beautyServices, a.carServices].find(Array.isArray) as unknown[] | undefined;
      return {
        profileId: p.id,
        category: { slug: p.categories!.slug, name_en: p.categories!.name_en, name_ar: p.categories!.name_ar },
        codes: (codes ?? []).filter((c): c is string => typeof c === "string"),
        yearsExperience: typeof a.yearsExperience === "number" && a.yearsExperience > 0 ? a.yearsExperience : null,
      };
    });
  const { data: projects } = services.length
    ? await db
        .from("work_projects")
        .select("profile_id, position, work_photos(url, caption, position)")
        .in(
          "profile_id",
          services.map((s) => s.profileId),
        )
        .eq("status", "approved")
        .order("position")
    : { data: [] };
  const photos = (projects ?? [])
    .flatMap((p) => [...(p.work_photos ?? [])].sort((x, y) => x.position - y.position).map((ph) => ({ url: ph.url, caption: ph.caption, profileId: p.profile_id })))
    .slice(0, 24);
  const place = places?.find((l) => l.id === b.area_id) ?? places?.find((l) => l.id === b.district_id) ?? null;
  return {
    id: b.id,
    kind: b.kind === "organization" ? "organization" : "company",
    name: b.name,
    logoUrl: b.logo_url,
    description: b.description,
    website: b.website,
    instagram: b.instagram,
    facebook: b.facebook,
    address: b.address,
    place: place ? { name_en: place.name_en, name_ar: place.name_ar } : null,
    districtId: b.district_id,
    areaId: b.area_id,
    ownerUserId: b.owner_user_id,
    services,
    photos,
  };
}

/** An Instagram or Facebook link from a handle or a URL ("@studio" or "instagram.com/studio"). */
export function socialUrl(network: "instagram" | "facebook", value: string | null): string | null {
  if (!value) return null;
  const v = value.trim();
  if (/^https?:\/\//i.test(v)) return v;
  const handle = v.replace(/^@/, "").replace(/^(www\.)?(instagram|facebook)\.com\//i, "");
  return /^[\w.\-]{1,100}$/.test(handle) ? `https://${network}.com/${handle}` : null;
}
