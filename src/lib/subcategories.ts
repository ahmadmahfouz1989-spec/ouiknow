import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Each category's subcategories (its specializations), from the
 * `subcategories` table. Read on almost every page (src/i18n/request.ts
 * merges the labels into the messages), so the whole table is kept in
 * memory for a minute; admin edits call `forgetSubcategories()`.
 */
export type Subcategory = {
  id: string;
  categorySlug: string;
  slug: string;
  nameEn: string;
  nameAr: string;
  status: "live" | "hidden";
  sortOrder: number;
};

const TTL_MS = 60_000;
let cache: { at: number; rows: Promise<Subcategory[]> } | null = null;

async function load(): Promise<Subcategory[]> {
  const { data, error } = await createAdminClient()
    .from("subcategories")
    .select("id, slug, name_en, name_ar, status, sort_order, categories!inner(slug)")
    .order("sort_order")
    .order("created_at");
  if (error) throw error;
  return (data ?? []).map((r) => ({
    id: r.id,
    categorySlug: r.categories.slug,
    slug: r.slug,
    nameEn: r.name_en,
    nameAr: r.name_ar,
    status: r.status === "hidden" ? "hidden" : "live",
    sortOrder: r.sort_order,
  }));
}

/** Every subcategory, live and hidden. Never throws: a failed read is an empty list (and isn't cached). */
export async function allSubcategories(): Promise<Subcategory[]> {
  if (!cache || Date.now() - cache.at > TTL_MS) {
    const rows = load();
    cache = { at: Date.now(), rows };
    rows.catch(() => {
      if (cache?.rows === rows) cache = null;
    });
  }
  return cache.rows.catch((e) => {
    console.error("[subcategories] not loaded:", e);
    return [];
  });
}

export function forgetSubcategories() {
  cache = null;
}

/** A category's subcategories, in order; hidden ones only when asked for. */
export async function subcategoriesOf(categorySlug: string, { includeHidden = false } = {}) {
  return (await allSubcategories()).filter((s) => s.categorySlug === categorySlug && (includeHidden || s.status === "live"));
}

/** The slugs a new or edited profile may pick: the live ones, plus any it already has (hidden since). */
export async function allowedSubcategorySlugs(categorySlug: string, alreadyHas: readonly string[] = []) {
  const all = await subcategoriesOf(categorySlug, { includeHidden: true });
  const kept = new Set(alreadyHas);
  return new Set(all.filter((s) => s.status === "live" || kept.has(s.slug)).map((s) => s.slug));
}

/**
 * Where a category's subcategory labels live in the messages:
 * Home maintenance keeps its existing "Trades" namespace; every other
 * category gets Subcategories.<category slug>.
 */
export function subcategoryNamespace(categorySlug: string): string {
  return categorySlug === "maintenance" ? "Trades" : `Subcategories.${categorySlug}`;
}

/** Which profile attribute holds a provider's subcategories (and a request's, for seekers). */
export function subcategoryAttributes(categorySlug: string): { provider: string; seeker: string } {
  return categorySlug === "maintenance" ? { provider: "trades", seeker: "tradesNeeded" } : { provider: "subcategories", seeker: "subcategories" };
}

/** The labels of every subcategory, as message trees to merge into the locale's messages. */
export async function subcategoryMessages(locale: string): Promise<Record<string, unknown>> {
  const out: { Trades: Record<string, string>; Subcategories: Record<string, Record<string, string>> } = { Trades: {}, Subcategories: {} };
  for (const s of await allSubcategories()) {
    const label = locale === "ar" ? s.nameAr : s.nameEn;
    if (s.categorySlug === "maintenance") out.Trades[s.slug] = label;
    else (out.Subcategories[s.categorySlug] ??= {})[s.slug] = label;
  }
  return out;
}
