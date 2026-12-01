import { hasLocale } from "next-intl";
import { getRequestConfig } from "next-intl/server";
import { routing } from "./routing";
import { subcategoryMessages } from "@/lib/subcategories";

export default getRequestConfig(async ({ requestLocale }) => {
  const requested = await requestLocale;
  const locale = hasLocale(routing.locales, requested) ? requested : routing.defaultLocale;

  return {
    locale,
    // Everyone is in Lebanon. Without this, times format in the server's
    // zone (UTC on Railway): an order stage at 14:05 showed as 12:05.
    timeZone: "Asia/Beirut",
    messages: await withSubcategories((await import(`../../messages/${locale}.json`)).default, locale),
  };
});

// Subcategory labels come from the database (lib/subcategories.ts), over
// the ones the files still carry, so a specialization an admin adds is
// named everywhere straight away.
async function withSubcategories(messages: Record<string, unknown>, locale: string) {
  const db = (await subcategoryMessages(locale)) as { Trades: Record<string, string>; Subcategories: Record<string, Record<string, string>> };
  return {
    ...messages,
    Trades: { ...(messages.Trades as Record<string, string>), ...db.Trades },
    Subcategories: { ...(messages.Subcategories as Record<string, unknown> | undefined), ...db.Subcategories },
  };
}
