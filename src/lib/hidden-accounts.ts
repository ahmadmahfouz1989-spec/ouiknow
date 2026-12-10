import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Accounts that work normally for themselves but never show up for anyone
 * else: not in browse, search, matches or rider requests. The App Store
 * reviewer's demo account is one; its "Demo Nanny" profile was listed
 * among real providers.
 */
const HIDDEN_EMAILS = ["appreview@oui-know.com"];

let cache: { ids: string[]; at: number } | null = null;
const TTL_MS = 10 * 60 * 1000;

export async function hiddenUserIds(): Promise<string[]> {
  if (cache && Date.now() - cache.at < TTL_MS) return cache.ids;
  const { data, error } = await createAdminClient().from("users").select("id").in("email", HIDDEN_EMAILS);
  // A failed lookup hides nobody, and is asked again next time.
  if (error) return cache?.ids ?? [];
  cache = { ids: (data ?? []).map((u) => u.id), at: Date.now() };
  return cache.ids;
}

/** A PostgREST `not in` list for user_id, or null when nobody is hidden. */
export function notInList(ids: string[]): string | null {
  return ids.length ? `(${ids.join(",")})` : null;
}

let suspendedCache: { ids: Set<string>; at: number } | null = null;

/**
 * Suspended accounts, for leaving them out of public lists: a handful at
 * most, so the whole list, kept a minute -- rather than sending every
 * listed person's id to be checked on each page.
 */
export async function suspendedUserIds(): Promise<Set<string>> {
  if (suspendedCache && Date.now() - suspendedCache.at < 60_000) return suspendedCache.ids;
  const { data, error } = await createAdminClient().from("users").select("id").eq("status", "suspended");
  if (error) return suspendedCache?.ids ?? new Set();
  suspendedCache = { ids: new Set((data ?? []).map((u) => u.id)), at: Date.now() };
  return suspendedCache.ids;
}
