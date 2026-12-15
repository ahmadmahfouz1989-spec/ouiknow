import { describe, expect, it } from "vitest";
import { normalizeCart } from "@/lib/store";
import { isSoldOut, stockOf, variantLabel, withBadges } from "@/lib/store-catalog";
import { trafficSource } from "@/lib/traffic-source";

const base = {
  id: "p1",
  sectionId: null,
  nameEn: "Dress",
  nameAr: "فستان",
  descriptionEn: null,
  descriptionAr: null,
  priceUsd: 20,
  compareAtUsd: null as number | null,
  photoUrls: [],
  stock: null as number | null,
  variants: [] as { id: string; colorEn: string | null; colorAr: string | null; colorHex: string | null; photoUrl: string | null; size: string | null; stock: number | null }[],
  soldCount: 0,
  createdAt: "2026-01-01T00:00:00Z",
  bestSeller: false,
  badges: [],
};
const v = (id: string, colorEn: string | null, size: string | null, stock: number | null) => ({ id, colorEn, colorAr: null, colorHex: null, photoUrl: null, size, stock });

describe("store options", () => {
  it("keeps one cart line per product and option", () => {
    const lines = normalizeCart([
      { productId: "a", variantId: "x", quantity: 1 },
      { productId: "a", variantId: "x", quantity: 2 },
      { productId: "a", variantId: "y", quantity: 1 },
      { productId: "b", quantity: 1 },
    ]);
    expect(lines).toEqual([
      { productId: "a", variantId: "x", quantity: 3 },
      { productId: "a", variantId: "y", quantity: 1 },
      { productId: "b", variantId: null, quantity: 1 },
    ]);
  });

  it("is sold out only when every option is", () => {
    expect(isSoldOut({ ...base, variants: [v("1", "Red", "M", 0), v("2", "Red", "L", 2)] })).toBe(false);
    expect(isSoldOut({ ...base, variants: [v("1", "Red", "M", 0), v("2", "Red", "L", 0)] })).toBe(true);
    expect(isSoldOut({ ...base, variants: [v("1", "Red", "M", null)] })).toBe(false);
    expect(isSoldOut({ ...base, stock: 0 })).toBe(true);
  });

  it("reads stock from the option picked", () => {
    const p = { ...base, variants: [v("1", "Red", "M", 4)] };
    expect(stockOf(p, "1")).toBe(4);
    expect(stockOf(p, "nope")).toBe(0);
    expect(stockOf({ ...base, stock: 7 }, null)).toBe(7);
    expect(variantLabel({ colorEn: "Red", colorAr: "أحمر", size: "M" }, true)).toBe("أحمر · M");
  });

  it("gives New, Sale and Best seller badges", () => {
    const now = Date.parse("2026-12-14T00:00:00Z");
    const [fresh, sale, best, marked] = withBadges(
      [
        { ...base, id: "fresh", createdAt: "2026-12-10T00:00:00Z" },
        { ...base, id: "sale", compareAtUsd: 30 },
        { ...base, id: "best", soldCount: 9 },
        { ...base, id: "marked", bestSeller: true },
      ],
      now,
    );
    expect(fresh!.badges).toEqual(["new"]);
    expect(sale!.badges).toEqual(["sale"]);
    expect(best!.badges).toEqual(["best"]);
    expect(marked!.badges).toEqual(["best"]);
  });
});

describe("traffic source", () => {
  const params = (q: string) => new URLSearchParams(q);
  it("prefers the ad's tag, then click ids, the in-app browser, the referrer", () => {
    expect(trafficSource({ params: params("utm_source=TikTok") })).toBe("tiktok");
    expect(trafficSource({ params: params("ttclid=1") })).toBe("tiktok");
    expect(trafficSource({ params: params(""), userAgent: "Mozilla/5.0 Instagram 300.0" })).toBe("instagram");
    expect(trafficSource({ params: params(""), userAgent: "x musical_ly_30" })).toBe("tiktok");
    expect(trafficSource({ params: params(""), referrer: "https://l.facebook.com/" })).toBe("facebook");
    expect(trafficSource({ params: params(""), referrer: "https://oui-know.com/en/feed" })).toBeNull();
    expect(trafficSource({ params: params(""), path: "/r/abc" })).toBe("referral");
  });
});
