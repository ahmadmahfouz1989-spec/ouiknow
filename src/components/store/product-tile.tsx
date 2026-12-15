"use client";

import Image from "next/image";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { isSoldOut, type CatalogProduct, type StoreBadge } from "@/lib/store-catalog";
import { useCart } from "@/components/store/cart";
import { useFavorites } from "@/components/store/favorites";
import { usd } from "@/components/store/money";
import { canOptimize } from "@/lib/image-src";
import { ui } from "@/lib/ui";

const BADGE_STYLE: Record<StoreBadge, string> = {
  sale: "bg-danger text-surface",
  best: "bg-warning text-ink",
  new: "bg-primary text-on-primary",
};

/** New · Best seller · Sale, over a product's photo. */
export function Badges({ badges, className = "" }: { badges: StoreBadge[]; className?: string }) {
  const t = useTranslations("Store");
  if (!badges.length) return null;
  return (
    <span className={"pointer-events-none flex flex-wrap gap-1 " + className}>
      {badges.map((b) => (
        <span key={b} className={`rounded-full px-2 py-0.5 text-[11px] font-bold shadow-sm ${BADGE_STYLE[b]}`}>
          {t(`badge_${b}`)}
        </span>
      ))}
    </span>
  );
}

/** The ❤️: keeps a product in Favorites (on this phone). */
export function FavoriteButton({ productId, className = "" }: { productId: string; className?: string }) {
  const t = useTranslations("Store");
  const favorites = useFavorites();
  const on = favorites.has(productId);
  return (
    <button
      type="button"
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        favorites.toggle(productId);
      }}
      aria-pressed={on}
      aria-label={on ? t("favoriteRemove") : t("favoriteAdd")}
      className={"grid size-9 place-items-center rounded-full bg-surface/90 shadow-sm backdrop-blur transition active:scale-90 " + className}
    >
      <svg viewBox="0 0 24 24" className={`size-5 ${on ? "fill-danger text-danger" : "fill-none text-ink"}`} stroke="currentColor" strokeWidth={1.8} aria-hidden>
        <path strokeLinejoin="round" d="M12 20s-7.5-4.6-7.5-10.1A4.4 4.4 0 0 1 12 7.3a4.4 4.4 0 0 1 7.5 2.6C19.5 15.4 12 20 12 20Z" />
      </svg>
    </button>
  );
}

export function Price({ p, large = false }: { p: Pick<CatalogProduct, "priceUsd" | "compareAtUsd">; large?: boolean }) {
  const sale = p.compareAtUsd !== null && p.compareAtUsd > p.priceUsd;
  return (
    <p className={large ? "text-lg" : "text-sm"}>
      <span className={`font-bold ${sale ? "text-danger" : "text-ink"}`}>{usd(p.priceUsd)}</span>
      {sale && <span className={`ms-1.5 text-muted line-through ${large ? "text-sm" : "text-xs"}`}>{usd(p.compareAtUsd!)}</span>}
    </p>
  );
}

/** A product in the grid. One with colors or sizes opens its page to pick; one without adds straight to the cart. */
export function ProductTile({ p, open }: { p: CatalogProduct; open: boolean }) {
  const t = useTranslations("Store");
  const locale = useLocale();
  const cart = useCart();
  const inCart = cart.totalOf(p.id);
  const soldOut = isSoldOut(p);
  const hasOptions = p.variants.length > 0;
  const name = locale === "ar" ? p.nameAr : p.nameEn;
  const colors = hasOptions ? [...new Map(p.variants.filter((v) => v.colorHex).map((v) => [v.colorEn, v.colorHex!])).values()] : [];
  return (
    <li className={ui.card + " flex flex-col overflow-hidden"}>
      <Link href={`/store/p/${p.id}`} className="relative block aspect-square bg-surface-sunken">
        {p.photoUrls[0] && <Image src={p.photoUrls[0]} alt={name} fill unoptimized={!canOptimize(p.photoUrls[0])} sizes="(max-width: 640px) 50vw, 300px" className={"object-cover" + (soldOut ? " opacity-60" : "")} />}
        <Badges badges={soldOut ? [] : p.badges} className="absolute start-2 top-2 max-w-[calc(100%-3.5rem)]" />
        {soldOut && <span className="absolute start-2 top-2 rounded-full bg-ink/80 px-2 py-0.5 text-xs font-semibold text-surface">{t("soldOut")}</span>}
        <FavoriteButton productId={p.id} className="absolute end-2 top-2" />
      </Link>
      <div className="flex flex-1 flex-col gap-1 p-3">
        <Link href={`/store/p/${p.id}`} className="line-clamp-2 text-sm font-semibold text-ink" dir="auto">
          {name}
        </Link>
        <Price p={p} />
        {colors.length > 1 && (
          <span className="flex gap-1" aria-hidden>
            {colors.slice(0, 6).map((hex) => (
              <span key={hex} className="size-3.5 rounded-full border border-border" style={{ background: hex }} />
            ))}
          </span>
        )}
        {hasOptions ? (
          <Link href={`/store/p/${p.id}`} aria-disabled={soldOut} className={(inCart ? ui.buttonSecondary : ui.buttonPrimary) + " mt-auto px-3! py-1.5! text-center text-sm" + (soldOut ? " pointer-events-none opacity-50" : "")}>
            {inCart ? t("inCart", { count: inCart }) : t("chooseOptions")}
          </Link>
        ) : (
          <button
            type="button"
            disabled={!open || soldOut || (p.stock !== null && inCart >= p.stock)}
            onClick={() => cart.add(p.id)}
            className={(inCart ? ui.buttonSecondary : ui.buttonPrimary) + " mt-auto px-3! py-1.5! text-sm"}
          >
            {inCart ? t("inCart", { count: inCart }) : t("add")}
          </button>
        )}
      </div>
    </li>
  );
}
