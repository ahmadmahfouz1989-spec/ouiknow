import { createAdminClient } from "@/lib/supabase/admin";

export type PlaceRow = { id: string; name_en: string; name_ar: string; level: string; parent_location_id: string | null };
export type DistrictGroup = { id: string; name: string; districts: { id: string; name: string }[] };

// Governorates and districts: fixed, so loaded once and kept (an hour).
let cache: { at: number; rows: PlaceRow[] } | null = null;

/** Lebanon's governorates and districts (qadas), in their usual order. */
export async function regionPlaces(): Promise<PlaceRow[]> {
  if (cache && Date.now() - cache.at < 3_600_000) return cache.rows;
  const { data, error } = await createAdminClient()
    .from("locations")
    .select("id, name_en, name_ar, level, parent_location_id, sort_order")
    .in("level", ["governorate", "district"])
    .not("code", "is", null)
    .order("sort_order");
  const rows = data ?? [];
  if (!error && rows.length) cache = { at: Date.now(), rows };
  return rows;
}

/** The districts under their governorates, named in one language: the list an area is picked from. */
export async function districtGroups(locale: string): Promise<DistrictGroup[]> {
  const places = await regionPlaces();
  const name = (p: PlaceRow) => (locale === "ar" ? p.name_ar : p.name_en);
  return places
    .filter((p) => p.level === "governorate")
    .map((g) => ({ id: g.id, name: name(g), districts: places.filter((d) => d.parent_location_id === g.id).map((d) => ({ id: d.id, name: name(d) })) }));
}

/** A district id from the list, or null. */
export async function districtById(id: string | null | undefined): Promise<PlaceRow | null> {
  if (!id) return null;
  return (await regionPlaces()).find((p) => p.id === id && p.level === "district") ?? null;
}
