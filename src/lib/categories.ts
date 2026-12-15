import { createClient } from "@/lib/supabase/server";

export type Category = {
  id: string;
  slug: string;
  name_en: string;
  name_ar: string;
  tagline_en: string;
  tagline_ar: string;
  icon: string;
  status: "live" | "coming_soon";
  href: string | null;
  sort_order: number;
  /** Words people search for it by, in any language (admins add more: Admin → Search words). */
  search_keywords: string[];
};

// The services hardly ever change (only by migrations), and every page
// asks for them: kept a minute, the same for everyone.
const TTL_MS = 60_000;
let cache: { at: number; rows: Category[] } | null = null;

export async function getCategories(): Promise<Category[]> {
  if (cache && Date.now() - cache.at < TTL_MS) return cache.rows;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("categories")
    .select("id, slug, name_en, name_ar, tagline_en, tagline_ar, icon, status, href, sort_order, search_keywords")
    .order("sort_order", { ascending: true });
  const rows = (data ?? []) as Category[];
  // A failed or empty read isn't kept: it's asked again next time.
  if (!error && rows.length) cache = { at: Date.now(), rows };
  return rows;
}

/** Forgets the kept list, so an admin's change shows at once on this server. */
export function forgetCategories() {
  cache = null;
}

export function categoryName(c: Category, locale: string) {
  return locale === "ar" ? c.name_ar : c.name_en;
}

export function categoryTagline(c: Category, locale: string) {
  return locale === "ar" ? c.tagline_ar : c.tagline_en;
}
