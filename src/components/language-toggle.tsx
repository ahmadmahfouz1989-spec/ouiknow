"use client";

import { useLocale } from "next-intl";
import { usePathname, useRouter } from "@/i18n/navigation";
import { LANGUAGE_CHOSEN_COOKIE } from "@/lib/language-ask";
import { request } from "@/lib/request";
import { track } from "@/lib/track";

const LANGUAGES = [
  { code: "en", label: "English", dir: "ltr" },
  { code: "ar", label: "العربية", dir: "rtl" },
] as const;

/** Kept a year: the question on first open isn't asked again, and links open in it. */
function rememberLanguage(code: string) {
  document.cookie = `${LANGUAGE_CHOSEN_COOKIE}=1; path=/; max-age=31536000; samesite=lax`;
  document.cookie = `NEXT_LOCALE=${code}; path=/; max-age=31536000; samesite=lax`;
}

/**
 * English | العربية, side by side: the whole app (and, signed in, the
 * notifications and emails) switches to the one picked.
 */
export default function LanguageToggle({ signedIn = true, className = "" }: { signedIn?: boolean; className?: string }) {
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();

  function pick(code: "en" | "ar") {
    if (code === locale) return;
    track("language_selected", { language: code, from: "toggle" });
    rememberLanguage(code);
    if (signedIn) request("/api/account/setup", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ language: code }) });
    const query = Object.fromEntries(new URLSearchParams(window.location.search).entries());
    router.replace({ pathname, query }, { locale: code });
  }

  return (
    <div role="group" aria-label="Language · اللغة" className={`inline-flex rounded-full border border-border bg-surface p-0.5 text-sm ${className}`}>
      {LANGUAGES.map((l) => (
        <button
          key={l.code}
          type="button"
          lang={l.code}
          dir={l.dir}
          aria-pressed={locale === l.code}
          onClick={() => pick(l.code)}
          className={`rounded-full px-3 py-1 font-semibold transition ${locale === l.code ? "bg-ink text-background" : "text-muted hover:text-ink"}`}
        >
          {l.label}
        </button>
      ))}
    </div>
  );
}
