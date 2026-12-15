/**
 * The area of Lebanon you picked at the top of Home (a governorate or
 * district id), in a cookie: Matches and Search then show people from
 * there unless you change their own area filter. Empty means all of
 * Lebanon.
 */
export const REGION_COOKIE = "region";
/**
 * Set once Home's area has started from the account's own area (sign-up,
 * or the middleware on a new device): after that, what they pick at the
 * top of Home -- All Lebanon included -- is left alone.
 */
export const REGION_INIT_COOKIE = "region_init";

/** Client only. */
export function rememberRegion(id: string) {
  document.cookie = id
    ? `${REGION_COOKIE}=${id}; path=/; max-age=31536000; samesite=lax`
    : `${REGION_COOKIE}=; path=/; max-age=0; samesite=lax`;
  // Their own pick, All Lebanon included: the account's area isn't put back.
  document.cookie = `${REGION_INIT_COOKIE}=1; path=/; max-age=31536000; samesite=lax`;
}

/** Client only. */
export function savedRegion() {
  return document.cookie.match(new RegExp(`(?:^|; )${REGION_COOKIE}=([^;]*)`))?.[1] ?? "";
}
