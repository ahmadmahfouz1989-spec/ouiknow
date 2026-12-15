"use client";

import { useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import type { Catalog, CatalogProduct } from "@/lib/store-catalog";
import { useCart } from "@/components/store/cart";
import { useFavorites } from "@/components/store/favorites";
import { usd } from "@/components/store/money";
import { ProductTile } from "@/components/store/product-tile";
import { BagIcon, SearchIcon } from "@/components/home-icons";
import { ui } from "@/lib/ui";

type Sort = "recommended" | "price" | "newest" | "best";
const SORTS: Sort[] = ["recommended", "price", "newest", "best"];
const FAVORITES = "favorites";

/** Lower-case, Arabic letter forms evened out, so "أحمر" finds "احمر". */
const fold = (s: string) => s.toLowerCase().replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي");

function sorted(products: CatalogProduct[], sort: Sort): CatalogProduct[] {
  if (sort === "recommended") return products;
  const copy = [...products];
  if (sort === "price") copy.sort((a, b) => a.priceUsd - b.priceUsd);
  if (sort === "newest") copy.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  if (sort === "best") copy.sort((a, b) => Number(b.badges.includes("best")) - Number(a.badges.includes("best")) || b.soldCount - a.soldCount);
  return copy;
}

export default function StoreClient({ catalog }: { catalog: Catalog }) {
  const t = useTranslations("Store");
  const locale = useLocale();
  const ar = locale === "ar";
  const cart = useCart();
  const favorites = useFavorites();
  // A section's id, FAVORITES, or null for All.
  const [tab, setTab] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<Sort>("recommended");

  const shown = useMemo(() => {
    const q = fold(query.trim());
    const matches = catalog.products.filter((p) => {
      if (tab === FAVORITES ? !favorites.ids.includes(p.id) : tab && p.sectionId !== tab) return false;
      if (!q) return true;
      const text = fold([p.nameEn, p.nameAr, p.descriptionEn, p.descriptionAr, ...p.variants.flatMap((v) => [v.colorEn, v.colorAr])].filter(Boolean).join(" "));
      return q.split(/\s+/).every((w) => text.includes(w));
    });
    return sorted(matches, sort);
  }, [catalog.products, tab, query, sort, favorites.ids]);

  const tabs: { id: string | null; label: string }[] = [
    { id: null, label: t("all") },
    ...catalog.sections.map((s) => ({ id: s.id, label: ar ? s.nameAr : s.nameEn })),
    { id: FAVORITES, label: `❤️ ${t("favorites")}` },
  ];

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-4 px-4 py-6">
      <header className="flex items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold">{t("title")}</h1>
          <p className="mt-1 text-sm text-muted">{t("subtitle")}</p>
          <p className="mt-1 text-xs text-muted">
            {t("cashOnDelivery")} ·{" "}
            {catalog.freeDeliveryOverUsd !== null
              ? t("deliveryFreeOver", { fee: usd(catalog.deliveryFeeUsd), over: usd(catalog.freeDeliveryOverUsd) })
              : catalog.deliveryFeeUsd > 0
                ? t("deliveryFee", { fee: usd(catalog.deliveryFeeUsd) })
                : t("deliveryFree")}
          </p>
        </div>
        <Link href="/store/cart" className={ui.buttonSecondary + " relative shrink-0"} aria-label={t("cart")}>
          <BagIcon className="size-5" />
          <span className="ms-1.5">{t("cart")}</span>
          {cart.count > 0 && <span className="absolute -end-1.5 -top-1.5 grid min-w-5 place-items-center rounded-full bg-primary px-1 text-xs font-bold text-on-primary">{cart.count}</span>}
        </Link>
      </header>

      {!catalog.open && <p className={ui.card + " p-4 text-sm"}>{t("closed")}</p>}

      {/* The sections across the top (All · Makeup · Clothes · Shoes · Favorites), sliding sideways on a phone. */}
      <div role="tablist" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
        {tabs.map((x) => (
          <button key={x.id ?? "all"} type="button" role="tab" onClick={() => setTab(x.id)} aria-selected={tab === x.id} className={ui.pill(tab === x.id) + " shrink-0"}>
            {x.label}
          </button>
        ))}
      </div>

      <div className="flex gap-2">
        <label className="relative flex-1">
          <span className="sr-only">{t("search")}</span>
          <SearchIcon className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
          <input type="search" dir="auto" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("search")} className={ui.input + " ps-9!"} />
        </label>
        <label className="shrink-0">
          <span className="sr-only">{t("sortLabel")}</span>
          <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} className={ui.select + " w-auto!"}>
            {SORTS.map((s) => (
              <option key={s} value={s}>
                {t(`sort_${s}`)}
              </option>
            ))}
          </select>
        </label>
      </div>

      {catalog.products.length === 0 ? (
        <p className="py-10 text-center text-sm text-muted">{t("empty")}</p>
      ) : shown.length === 0 ? (
        <p className="py-10 text-center text-sm text-muted">{query.trim() ? t("noResults", { q: query.trim() }) : tab === FAVORITES ? t("noFavorites") : t("sectionEmpty")}</p>
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {shown.map((p) => (
            <ProductTile key={p.id} p={p} open={catalog.open} />
          ))}
        </ul>
      )}
    </div>
  );
}
