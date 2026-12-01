"use client";

import { useTranslations } from "next-intl";
import { LOOK } from "@/components/category-look";
import { ui } from "@/lib/ui";

/**
 * Explore's filters: everything, shared work (and offers) or requests,
 * and one service at a time, as a row of chips that scrolls sideways.
 */
export default function ExploreFilters({
  categories,
  category,
  onCategory,
  view,
  onView,
}: {
  categories: { slug: string; name: string }[];
  category: string | null;
  onCategory: (slug: string | null) => void;
  view: "all" | "work" | "requests";
  onView: (view: "all" | "work" | "requests") => void;
}) {
  const t = useTranslations("Feed");
  return (
    <div className="flex flex-col gap-2">
      <div className="flex gap-2" role="group" aria-label={t("filterKind")}>
        {(["all", "work", "requests"] as const).map((v) => (
          <button key={v} type="button" onClick={() => onView(v)} aria-pressed={view === v} className={ui.pill(view === v)}>
            {t(`view_${v}`)}
          </button>
        ))}
      </div>
      {categories.length > 0 && (
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]" role="group" aria-label={t("filterService")}>
          <button type="button" onClick={() => onCategory(null)} aria-pressed={category === null} className={ui.pill(category === null) + " shrink-0"}>
            {t("allServices")}
          </button>
          {categories.map((c) => {
            const look = LOOK[c.slug];
            return (
              <button
                key={c.slug}
                type="button"
                onClick={() => onCategory(category === c.slug ? null : c.slug)}
                aria-pressed={category === c.slug}
                className={ui.pill(category === c.slug) + " inline-flex shrink-0 items-center gap-1.5"}
              >
                {look && <look.Icon className="size-4" />}
                {c.name}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
