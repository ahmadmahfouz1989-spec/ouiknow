/**
 * Provider types that go by a business name instead of the person's
 * (cleaning, beauty, car, and the standard categories). Matches is_business_profile() in the database.
 */
export const BUSINESS_PROVIDER_TYPES = ["team", "company", "salon", "garage", "organization"] as const;

export function isBusinessType(providerType: unknown): boolean {
  return (BUSINESS_PROVIDER_TYPES as readonly string[]).includes(String(providerType ?? ""));
}

/**
 * A new profile starts as the account type picked on the welcome screen,
 * when the category has it. A business starts with its own name to type,
 * not the person's (same as picking it in the form).
 */
export function withPresetType<S extends { providerType: string; fullName?: string }>(state: S, preset: string | undefined, allowed: readonly string[]): S {
  if (state.providerType || !preset || !allowed.includes(preset)) return state;
  return { ...state, providerType: preset, ...(isBusinessType(preset) && "fullName" in state ? { fullName: "" } : {}) };
}

/** That account type, in a category's own words: a company is a salon in beauty, a garage or company for cars. */
export function presetProviderType(categorySlug: string, accountType: string | undefined): string | undefined {
  if (accountType === "individual") return "individual";
  if (accountType === "organization") return "organization";
  if (accountType === "company") return categorySlug === "beauty" ? "salon" : "company";
  return undefined;
}
