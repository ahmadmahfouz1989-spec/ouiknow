import type { SupabaseClient, User } from "@supabase/supabase-js";

/** What a signed session says about who's signed in: what pages and routes use. */
export type SessionUser = Pick<User, "id" | "email" | "phone" | "app_metadata" | "user_metadata">;

/**
 * Who's signed in, from the session's signed token, checked here against
 * the project's public signing key (fetched once and kept), rather than
 * a trip to Supabase's auth server on every page and request. A token that
 * has expired is refreshed first, as before. A suspended account is still
 * refused by the account-status check that follows each use.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function sessionUser(supabase: SupabaseClient<any, any, any>): Promise<SessionUser | null> {
  const { data, error } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (error || !claims?.sub) return null;
  return {
    id: claims.sub,
    email: (claims.email as string | undefined) || undefined,
    phone: (claims.phone as string | undefined) || undefined,
    app_metadata: (claims.app_metadata ?? {}) as User["app_metadata"],
    user_metadata: (claims.user_metadata ?? {}) as User["user_metadata"],
  };
}
