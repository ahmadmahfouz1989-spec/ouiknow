/**
 * Provider types that go by a business name instead of the person's
 * (cleaning, beauty, car, and the standard categories). Matches is_business_profile() in the database.
 */
export const BUSINESS_PROVIDER_TYPES = ["team", "company", "salon", "garage", "organization"] as const;

export function isBusinessType(providerType: unknown): boolean {
  return (BUSINESS_PROVIDER_TYPES as readonly string[]).includes(String(providerType ?? ""));
}

/** A new profile starts as the account type picked on the welcome screen, when the category has it. */
export function withPresetType<S extends { providerType: string }>(state: S, preset: string | undefined, allowed: readonly string[]): S {
  return !state.providerType && preset && allowed.includes(preset) ? { ...state, providerType: preset } : state;
}

/** That account type, in a category's own words: a company is a salon in beauty, a garage or company for cars. */
export function presetProviderType(categorySlug: string, accountType: string | undefined): string | undefined {
  if (accountType === "individual") return "individual";
  if (accountType === "organization") return "organization";
  if (accountType === "company") return categorySlug === "beauty" ? "salon" : "company";
  return undefined;
}
