// Every category with working onboarding, matching and dashboards. Kept
// apart from ./categories.ts (which imports the server Supabase client) so
// client components can use it too. A new category is added here, plus a
// schema pair in CATEGORY_SCHEMAS (src/app/api/generic-profile/route.ts),
// a form pair in category-onboarding-client.tsx and a scoring branch in
// src/lib/matching/generic-recompute.ts.
export const CATEGORY_SLUGS = [
  "errands",
  "nanny",
  "nursing",
  "tutoring",
  "maintenance",
  "cleaning",
  "beauty",
  "car",
  ...["legal", "engineering", "medical", "finance", "digital", "translation", "media", "events", "education"],
] as const;

/**
 * Categories on the standard form (validation/standard.ts): no questions
 * of their own, just their subcategories (from the database). A new one is
 * a categories row, its subcategories, an entry here and in CATEGORY_SLUGS,
 * and its Nav label and look (components/category-look.tsx).
 */
export const STANDARD_CATEGORY_SLUGS = ["legal", "engineering", "medical", "finance", "digital", "translation", "media", "events", "education"] as const;

/** Standard categories whose providers must upload a license or syndicate card. */
export const LICENSED_CATEGORY_SLUGS: readonly string[] = ["legal", "engineering", "medical"];

export function isStandardCategory(slug: string): boolean {
  return (STANDARD_CATEGORY_SLUGS as readonly string[]).includes(slug);
}

export type CategorySlug = (typeof CATEGORY_SLUGS)[number];

export function isCategorySlug(slug: string): slug is CategorySlug {
  return (CATEGORY_SLUGS as readonly string[]).includes(slug);
}
