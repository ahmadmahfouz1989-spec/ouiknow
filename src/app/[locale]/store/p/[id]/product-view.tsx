"use client";

import { useState } from "react";
import Image from "next/image";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import type { CatalogProduct } from "@/lib/store";
import { useCart } from "@/components/store/cart";
import { usd } from "@/components/store/money";
import { canOptimize } from "@/lib/image-src";
import { ui } from "@/lib/ui";

export default function ProductView({ product: p, open }: { product: CatalogProduct; open: boolean }) {
  const t = useTranslations("Store");
  const locale = useLocale();
  const ar = locale === "ar";
  const cart = useCart();
  const [photo, setPhoto] = useState(0);
  const inCart = cart.lines.find((l) => l.productId === p.id)?.quantity ?? 0;
  const soldOut = p.stock !== null && p.stock <= 0;
  const name = ar ? p.nameAr : p.nameEn;
  const description = ar ? (p.descriptionAr ?? p.descriptionEn) : (p.descriptionEn ?? p.descriptionAr);

  return (
    <div className="grid gap-5 sm:grid-cols-2">
      <div className="flex flex-col gap-2">
        <div className="relative aspect-square overflow-hidden rounded-2xl bg-surface-sunken">
          {p.photoUrls[photo] && <Image src={p.photoUrls[photo]!} alt={name} fill unoptimized={!canOptimize(p.photoUrls[photo]!)} sizes="(max-width: 640px) 100vw, 400px" className="object-cover" priority />}
        </div>
        {p.photoUrls.length > 1 && (
          <div className="flex gap-2 overflow-x-auto">
            {p.photoUrls.map((url, i) => (
              <button key={url} type="button" onClick={() => setPhoto(i)} className={`relative size-16 shrink-0 overflow-hidden rounded-lg border-2 ${i === photo ? "border-primary" : "border-transparent"}`}>
                <Image src={url} alt="" fill unoptimized={!canOptimize(url)} sizes="64px" className="object-cover" />
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="flex flex-col gap-3">
        <h1 className="font-display text-2xl font-bold" dir="auto">
          {name}
        </h1>
        <p className="text-lg">
          <span className="font-bold">{usd(p.priceUsd, locale)}</span>
          {p.compareAtUsd && <span className="ms-2 text-sm text-muted line-through">{usd(p.compareAtUsd, locale)}</span>}
        </p>
        {soldOut ? (
          <p className="text-sm font-semibold text-danger">{t("soldOut")}</p>
        ) : p.stock !== null && p.stock <= 5 ? (
          <p className="text-sm text-warning">{t("fewLeft", { count: p.stock })}</p>
        ) : null}
        {inCart > 0 ? (
          <div className="flex items-center gap-3">
            <button type="button" onClick={() => cart.setQuantity(p.id, inCart - 1)} className={ui.buttonSecondary + " px-4!"} aria-label={t("less")}>
              −
            </button>
            <span className="min-w-6 text-center font-semibold tabular-nums">{inCart}</span>
            <button type="button" disabled={p.stock !== null && inCart >= p.stock} onClick={() => cart.add(p.id)} className={ui.buttonSecondary + " px-4!"} aria-label={t("more")}>
              +
            </button>
            <Link href="/store/cart" className={ui.buttonPrimary + " ms-auto"}>
              {t("goToCart")}
            </Link>
          </div>
        ) : (
          <button type="button" disabled={!open || soldOut} onClick={() => cart.add(p.id)} className={ui.buttonPrimary}>
            {open ? t("add") : t("closedShort")}
          </button>
        )}
        <p className="text-xs text-muted">{t("cashOnDelivery")}</p>
        {description && (
          <p className="whitespace-pre-line text-ink" dir="auto">
            {description}
          </p>
        )}
      </div>
    </div>
  );
}
