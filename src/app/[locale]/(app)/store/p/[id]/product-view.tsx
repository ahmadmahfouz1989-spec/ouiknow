"use client";

import { useMemo, useState } from "react";
import Image from "next/image";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { isSoldOut, type CatalogProduct, type CatalogVariant } from "@/lib/store-catalog";
import { useCart } from "@/components/store/cart";
import { Badges, FavoriteButton, Price, ProductTile } from "@/components/store/product-tile";
import { canOptimize } from "@/lib/image-src";
import { ui } from "@/lib/ui";

const left = (v: CatalogVariant | undefined) => (v ? (v.stock === null ? Infinity : v.stock) : 0);

/**
 * One product. With options, the customer picks a color (its photo shows)
 * and/or a size before it can go in the cart; an option with nothing left
 * shows crossed out and can't be picked.
 */
export default function ProductView({ product: p, open, similar }: { product: CatalogProduct; open: boolean; similar: CatalogProduct[] }) {
  const t = useTranslations("Store");
  const locale = useLocale();
  const ar = locale === "ar";
  const cart = useCart();

  // Colors and sizes in the order the admin put them.
  const colors = useMemo(() => {
    const seen = new Map<string, CatalogVariant>();
    for (const v of p.variants) if (v.colorEn && !seen.has(v.colorEn)) seen.set(v.colorEn, v);
    return [...seen.values()];
  }, [p.variants]);
  const sizes = useMemo(() => [...new Set(p.variants.map((v) => v.size).filter((s): s is string => !!s))], [p.variants]);
  const hasColors = colors.length > 0;
  const hasSizes = sizes.length > 0;

  const [color, setColor] = useState<string | null>(hasColors && colors.length === 1 ? colors[0]!.colorEn : null);
  const [size, setSize] = useState<string | null>(hasSizes && sizes.length === 1 ? sizes[0]! : null);
  const [photo, setPhoto] = useState(0);
  const [hint, setHint] = useState<string | null>(null);

  const variantFor = (c: string | null, s: string | null) => p.variants.find((v) => (v.colorEn ?? null) === (hasColors ? c : null) && (v.size ?? null) === (hasSizes ? s : null));
  const chosen = p.variants.length ? variantFor(color, size) : undefined;
  // A color is out when every size of it is; a size, when it's out in the chosen color (or in every color).
  const colorOut = (c: string) => p.variants.filter((v) => v.colorEn === c).every((v) => left(v) <= 0);
  const sizeOut = (s: string) => (color ? left(variantFor(color, s)) <= 0 : p.variants.filter((v) => v.size === s).every((v) => left(v) <= 0));

  // The chosen color's photo first, then the product's own.
  const colorPhoto = color ? colors.find((c) => c.colorEn === color)?.photoUrl : null;
  const photos = [...new Set([colorPhoto, ...p.photoUrls].filter((u): u is string => !!u))];
  const shownPhoto = photos[Math.min(photo, photos.length - 1)];

  const variantId = chosen?.id ?? null;
  const stock = p.variants.length ? (chosen ? chosen.stock : null) : p.stock;
  const inCart = cart.quantityOf(p.id, variantId);
  const allOut = isSoldOut(p);
  const chosenOut = p.variants.length ? !!chosen && left(chosen) <= 0 : allOut;
  const name = ar ? p.nameAr : p.nameEn;
  const description = ar ? (p.descriptionAr ?? p.descriptionEn) : (p.descriptionEn ?? p.descriptionAr);

  function addToCart() {
    if (p.variants.length && !chosen) {
      setHint(hasColors && !color && hasSizes && !size ? t("pickBoth") : hasColors && !color ? t("pickColor") : t("pickSize"));
      return;
    }
    setHint(null);
    cart.add(p.id, variantId);
  }

  const optionClass = (on: boolean, out: boolean) =>
    `min-w-11 rounded-xl border px-3 py-2 text-sm font-medium transition ${on ? "border-primary bg-primary-soft text-primary ring-2 ring-primary/25" : "border-border-strong text-ink"} ${out ? "text-muted line-through opacity-50" : ""}`;

  return (
    <div className="flex flex-col gap-8">
      <div className="grid gap-5 sm:grid-cols-2">
        <div className="flex flex-col gap-2">
          <div className="relative aspect-square overflow-hidden rounded-2xl bg-surface-sunken">
            {shownPhoto && <Image key={shownPhoto} src={shownPhoto} alt={name} fill unoptimized={!canOptimize(shownPhoto)} sizes="(max-width: 640px) 100vw, 400px" className="object-cover" priority />}
            <Badges badges={allOut ? [] : p.badges} className="absolute start-3 top-3" />
            <FavoriteButton productId={p.id} className="absolute end-3 top-3 size-10!" />
          </div>
          {photos.length > 1 && (
            <div className="flex gap-2 overflow-x-auto">
              {photos.map((url, i) => (
                <button key={url} type="button" onClick={() => setPhoto(i)} className={`relative size-16 shrink-0 overflow-hidden rounded-lg border-2 ${url === shownPhoto ? "border-primary" : "border-transparent"}`}>
                  <Image src={url} alt="" fill unoptimized={!canOptimize(url)} sizes="64px" className="object-cover" />
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <h1 className="font-display text-2xl font-bold" dir="auto">
              {name}
            </h1>
            <Price p={p} large />
          </div>

          {hasColors && (
            <fieldset className="flex flex-col gap-2">
              <legend className={ui.label}>
                {t("color")}
                {color && <span className="ms-1.5 font-normal text-muted">· {ar ? (colors.find((c) => c.colorEn === color)?.colorAr ?? color) : color}</span>}
              </legend>
              <div className="flex flex-wrap gap-2">
                {colors.map((c) => {
                  const out = colorOut(c.colorEn!);
                  const on = color === c.colorEn;
                  return (
                    <button
                      key={c.colorEn}
                      type="button"
                      disabled={out}
                      aria-pressed={on}
                      title={ar ? (c.colorAr ?? c.colorEn!) : c.colorEn!}
                      onClick={() => {
                        setColor(c.colorEn);
                        setPhoto(0);
                        setHint(null);
                      }}
                      className={optionClass(on, out) + " flex items-center gap-2"}
                    >
                      {c.colorHex && <span className="size-5 rounded-full border border-border" style={{ background: c.colorHex }} aria-hidden />}
                      {ar ? (c.colorAr ?? c.colorEn) : c.colorEn}
                    </button>
                  );
                })}
              </div>
            </fieldset>
          )}

          {hasSizes && (
            <fieldset className="flex flex-col gap-2">
              <legend className={ui.label}>{t("size")}</legend>
              <div className="flex flex-wrap gap-2">
                {sizes.map((s) => {
                  const out = sizeOut(s);
                  return (
                    <button
                      key={s}
                      type="button"
                      disabled={out}
                      aria-pressed={size === s}
                      onClick={() => {
                        setSize(s);
                        setHint(null);
                      }}
                      className={optionClass(size === s, out)}
                    >
                      {s}
                    </button>
                  );
                })}
              </div>
            </fieldset>
          )}

          {allOut || chosenOut ? (
            <p className="text-sm font-semibold text-danger">{t("soldOut")}</p>
          ) : stock !== null && stock <= 5 && (!p.variants.length || chosen) ? (
            <p className="text-sm text-warning">{t("fewLeft", { count: stock })}</p>
          ) : null}

          {inCart > 0 ? (
            <div className="flex items-center gap-3">
              <button type="button" onClick={() => cart.setQuantity(p.id, inCart - 1, variantId)} className={ui.buttonSecondary + " px-4!"} aria-label={t("less")}>
                −
              </button>
              <span className="min-w-6 text-center font-semibold tabular-nums">{inCart}</span>
              <button type="button" disabled={stock !== null && inCart >= stock} onClick={() => cart.add(p.id, variantId)} className={ui.buttonSecondary + " px-4!"} aria-label={t("more")}>
                +
              </button>
              <Link href="/store/cart" className={ui.buttonPrimary + " ms-auto"}>
                {t("goToCart")}
              </Link>
            </div>
          ) : (
            <button type="button" disabled={!open || allOut || chosenOut} onClick={addToCart} className={ui.buttonPrimary}>
              {open ? t("add") : t("closedShort")}
            </button>
          )}
          {hint && (
            <p role="alert" className="-mt-2 text-sm font-medium text-danger">
              {hint}
            </p>
          )}
          <p className="text-xs text-muted">{t("cashOnDelivery")}</p>
          {description && (
            <p className="whitespace-pre-line text-ink" dir="auto">
              {description}
            </p>
          )}
        </div>
      </div>

      {similar.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="font-display text-lg font-semibold">{t("similar")}</h2>
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {similar.map((x) => (
              <ProductTile key={x.id} p={x} open={open} />
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
