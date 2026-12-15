/**
 * The Store's products as its screens show them, and the small rules the
 * browser needs too (badges, sold out, stock of an option). No server
 * imports here: product pages and the cart run these in the browser.
 */

/** One color / size a product comes in. */
export type CatalogVariant = {
  id: string;
  colorEn: string | null;
  colorAr: string | null;
  colorHex: string | null;
  photoUrl: string | null;
  size: string | null;
  /** null: always available. */
  stock: number | null;
};

export type StoreBadge = "new" | "best" | "sale";

/** A product as the store's screens show it (no internal fields). */
export type CatalogProduct = {
  id: string;
  sectionId: string | null;
  nameEn: string;
  nameAr: string;
  descriptionEn: string | null;
  descriptionAr: string | null;
  priceUsd: number;
  compareAtUsd: number | null;
  photoUrls: string[];
  /** null: always available. With options, the options' stock counts instead. */
  stock: number | null;
  variants: CatalogVariant[];
  soldCount: number;
  createdAt: string;
  badges: StoreBadge[];
};

const NEW_FOR_DAYS = 21;

/** New (added in the last three weeks), Best seller (marked, or among the three that sold most), Sale (a crossed-out price). */
export function withBadges<T extends Omit<CatalogProduct, "badges"> & { bestSeller: boolean }>(products: T[], now = Date.now()): CatalogProduct[] {
  const top = new Set(
    [...products]
      .filter((p) => p.soldCount >= 3)
      .sort((a, b) => b.soldCount - a.soldCount)
      .slice(0, 3)
      .map((p) => p.id),
  );
  return products.map(({ bestSeller, ...p }) => {
    const badges: StoreBadge[] = [];
    if (p.compareAtUsd !== null && p.compareAtUsd > p.priceUsd) badges.push("sale");
    if (bestSeller || top.has(p.id)) badges.push("best");
    if (now - Date.parse(p.createdAt) < NEW_FOR_DAYS * 86_400_000) badges.push("new");
    return { ...p, badges };
  });
}

/** Whether nothing of it is left: its own stock, or every option's. */
export function isSoldOut(p: Pick<CatalogProduct, "stock" | "variants">): boolean {
  if (p.variants.length) return p.variants.every((v) => v.stock !== null && v.stock <= 0);
  return p.stock !== null && p.stock <= 0;
}

/** How many of a product (or one of its options) are left; null: not counted. */
export function stockOf(p: Pick<CatalogProduct, "stock" | "variants">, variantId: string | null | undefined): number | null {
  if (!p.variants.length) return p.stock;
  const v = p.variants.find((x) => x.id === variantId);
  return v ? v.stock : 0;
}

/** "Red · M" for an option, in the language shown. */
export function variantLabel(v: Pick<CatalogVariant, "colorEn" | "colorAr" | "size">, ar: boolean): string {
  return [ar ? (v.colorAr ?? v.colorEn) : v.colorEn, v.size].filter(Boolean).join(" · ");
}

export type Catalog = {
  open: boolean;
  deliveryFeeUsd: number;
  freeDeliveryOverUsd: number | null;
  sections: { id: string; nameEn: string; nameAr: string }[];
  products: CatalogProduct[];
};
