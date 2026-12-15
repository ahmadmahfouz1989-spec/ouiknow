"use client";

import { useLocale, useTranslations } from "next-intl";

/**
 * What to show for an error an API sent back. A known `code` shows the
 * screen's own words (ServerErrors.<code>); otherwise the server's text,
 * which is English -- so an Arabic screen shows the fallback instead,
 * never a sentence in the other language.
 */
export function useServerError() {
  const t = useTranslations("ServerErrors");
  const locale = useLocale();
  return (body: unknown, fallback: string): string => {
    const b = (body ?? null) as { error?: unknown; code?: unknown } | null;
    if (typeof b?.code === "string" && t.has(b.code)) return t(b.code);
    if (typeof b?.error === "string" && (locale !== "ar" || /[؀-ۿ]/.test(b.error))) return b.error;
    return fallback;
  };
}
