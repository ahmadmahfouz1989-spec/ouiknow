/**
 * Words shown in both languages whatever the app's language: the app's own
 * on top, the other underneath in smaller type (categories, and the "What
 * brings you here?" answers). Each line carries its own language and
 * direction, so Arabic reads right to left inside an English page too.
 */
export default function TwoLanguages({
  en,
  ar,
  locale,
  className = "",
  mainClassName = "",
  otherClassName = "text-xs text-muted",
}: {
  en: string;
  ar: string;
  locale: string;
  className?: string;
  mainClassName?: string;
  otherClassName?: string;
}) {
  const arabicFirst = locale === "ar";
  const main = arabicFirst ? { text: ar, lang: "ar", dir: "rtl" } : { text: en, lang: "en", dir: "ltr" };
  const other = arabicFirst ? { text: en, lang: "en", dir: "ltr" } : { text: ar, lang: "ar", dir: "rtl" };
  // Same as the main line when a name has no translation: shown once.
  const same = main.text.trim() === other.text.trim();
  // Both lines line up with the page (left in English, right in Arabic), not each with its own language.
  const align = arabicFirst ? "text-right" : "text-left";
  return (
    <span className={`flex min-w-0 flex-col ${className}`}>
      <span lang={main.lang} dir={main.dir} className={`block ${align} ${mainClassName}`}>
        {main.text}
      </span>
      {!same && (
        <span lang={other.lang} dir={other.dir} className={`block ${align} ${otherClassName}`}>
          {other.text}
        </span>
      )}
    </span>
  );
}
