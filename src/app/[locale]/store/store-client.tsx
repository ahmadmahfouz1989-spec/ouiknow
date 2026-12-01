"use client";

import { useState } from "react";
import Image from "next/image";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import type { Catalog, CatalogProduct } from "@/lib/store";
import { useCart } from "@/components/store/cart";
import { usd } from "@/components/store/money";
import { canOptimize } from "@/lib/image-src";
import { BagIcon } from "@/components/home-icons";
import { ui } from "@/lib/ui";

export default function StoreClient({ catalog }: { catalog: Catalog }) {
  const t = useTranslations("Store");
  const locale = useLocale();
  const ar = locale === "ar";
  const cart = useCart();
  const [section, setSection] = useState<string | null>(null);
  const shown = catalog.products.filter((p) => !section || p.sectionId === section);
  const usedSections = catalog.sections.filter((s) => catalog.products.some((p) => p.sectionId === s.id));

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-5 px-4 py-6">
      <header className="flex items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold">{t("title")}</h1>
          <p className="mt-1 text-sm text-muted">{t("subtitle")}</p>
          <p className="mt-1 text-xs text-muted">
            {t("cashOnDelivery")} ·{" "}
            {catalog.freeDeliveryOverUsd !== null
              ? t("deliveryFreeOver", { fee: usd(catalog.deliveryFeeUsd, locale), over: usd(catalog.freeDeliveryOverUsd, locale) })
              : catalog.deliveryFeeUsd > 0
                ? t("deliveryFee", { fee: usd(catalog.deliveryFeeUsd, locale) })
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

      {usedSections.length > 1 && (
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
          <button type="button" onClick={() => setSection(null)} aria-pressed={section === null} className={ui.pill(section === null) + " shrink-0"}>
            {t("all")}
          </button>
          {usedSections.map((s) => (
            <button key={s.id} type="button" onClick={() => setSection(s.id)} aria-pressed={section === s.id} className={ui.pill(section === s.id) + " shrink-0"}>
              {ar ? s.nameAr : s.nameEn}
            </button>
          ))}
        </div>
      )}

      {catalog.products.length === 0 ? (
        <p className="py-10 text-center text-sm text-muted">{t("empty")}</p>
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

function ProductTile({ p, open }: { p: CatalogProduct; open: boolean }) {
  const t = useTranslations("Store");
  const locale = useLocale();
  const cart = useCart();
  const inCart = cart.lines.find((l) => l.productId === p.id)?.quantity ?? 0;
  const soldOut = p.stock !== null && p.stock <= 0;
  const name = locale === "ar" ? p.nameAr : p.nameEn;
  return (
    <li className={ui.card + " flex flex-col overflow-hidden"}>
      <Link href={`/store/p/${p.id}`} className="relative block aspect-square bg-surface-sunken">
        {p.photoUrls[0] && <Image src={p.photoUrls[0]} alt={name} fill unoptimized={!canOptimize(p.photoUrls[0])} sizes="(max-width: 640px) 50vw, 300px" className="object-cover" />}
        {soldOut && <span className="absolute start-2 top-2 rounded-full bg-ink/80 px-2 py-0.5 text-xs font-semibold text-surface">{t("soldOut")}</span>}
      </Link>
      <div className="flex flex-1 flex-col gap-1 p-3">
        <Link href={`/store/p/${p.id}`} className="line-clamp-2 text-sm font-semibold text-ink" dir="auto">
          {name}
        </Link>
        <p className="text-sm">
          <span className="font-bold text-ink">{usd(p.priceUsd, locale)}</span>
          {p.compareAtUsd && <span className="ms-1.5 text-xs text-muted line-through">{usd(p.compareAtUsd, locale)}</span>}
        </p>
        <button
          type="button"
          disabled={!open || soldOut || (p.stock !== null && inCart >= p.stock)}
          onClick={() => cart.add(p.id)}
          className={(inCart ? ui.buttonSecondary : ui.buttonPrimary) + " mt-auto px-3! py-1.5! text-sm"}
        >
          {inCart ? t("inCart", { count: inCart }) : t("add")}
        </button>
      </div>
    </li>
  );
}
