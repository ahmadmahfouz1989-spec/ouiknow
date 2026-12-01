// A standard category's subcategory label (Subcategories.<category>.<code>,
// merged in from the database by src/i18n/request.ts) when only the code
// is at hand: match cards and profile pages don't always know the
// category, and codes are named so they don't clash across categories.
// Works with useMessages() on the client and getMessages() on the server.

type Messages = Record<string, unknown>;

export function subcategoryLabel(messages: Messages, code: string, categorySlug?: string): string {
  const all = (messages.Subcategories ?? {}) as Record<string, Record<string, string> | undefined>;
  const label = categorySlug ? all[categorySlug]?.[code] : Object.values(all).find((c) => c && typeof c[code] === "string")?.[code];
  return label ?? code.replace(/[_-]+/g, " ");
}
