import type { createAdminClient } from "@/lib/supabase/admin";
import type { Tables } from "@/lib/supabase/database.types";
import { ensureErrandRequestProfile } from "@/lib/job-request-profile";
import { errandSettings, logOrderEvent, nextWaveOrClose, openMinutesFor, type OrderActor } from "@/lib/errand-orders";
import { notify } from "@/lib/push";
import { withBadges, type Catalog } from "@/lib/store-catalog";

export { isSoldOut, stockOf, variantLabel, withBadges } from "@/lib/store-catalog";
export type { Catalog, CatalogProduct, CatalogVariant, StoreBadge } from "@/lib/store-catalog";

type Db = ReturnType<typeof createAdminClient>;

/**
 * ouiKnow Store: products ouiKnow sells itself, paid in cash on
 * delivery. An order is placed (stock taken at once), confirmed by the
 * team while they prepare it, then sent to the riders on ouiKnow as an
 * ordinary delivery (errand_orders: pickup at the store, drop-off at the
 * customer), which is how it's tracked and delivered.
 */
export type StoreSettings = Tables<"store_settings">;
export type StoreProduct = Tables<"store_products">;
export type StoreOrder = Tables<"store_orders">;
export type StoreOrderStatus = "placed" | "confirmed" | "dispatched" | "delivered" | "cancelled";

export const MAX_CART_LINES = 30;
export const MAX_QUANTITY = 20;

export async function storeSettings(db: Db): Promise<StoreSettings> {
  const { data } = await db.from("store_settings").select("*").eq("id", true).single();
  return data!;
}

const money = (n: number) => Math.round(n * 100) / 100;

/** The delivery fee for an order of this much: flat, free above the store's amount. */
export function deliveryFee(settings: Pick<StoreSettings, "delivery_fee_usd" | "free_delivery_over_usd">, itemsTotal: number): number {
  const freeOver = settings.free_delivery_over_usd === null ? null : Number(settings.free_delivery_over_usd);
  return freeOver !== null && itemsTotal >= freeOver ? 0 : Number(settings.delivery_fee_usd);
}

/** variantId: the color / size picked, for a product that comes in options. */
export type CartLine = { productId: string; variantId?: string | null; quantity: number };

/** Same product and option twice is one line; quantities within limits. */
export function normalizeCart(lines: CartLine[]): CartLine[] {
  const byKey = new Map<string, CartLine>();
  for (const l of lines) {
    const key = `${l.productId}|${l.variantId ?? ""}`;
    const before = byKey.get(key)?.quantity ?? 0;
    byKey.set(key, { productId: l.productId, variantId: l.variantId ?? null, quantity: Math.min(MAX_QUANTITY, before + Math.max(1, Math.floor(l.quantity))) });
  }
  return [...byKey.values()].slice(0, MAX_CART_LINES);
}

export type PlaceOrderInput = {
  lines: CartLine[];
  dropoffDistrictId: string;
  dropoffAreaId: string | null;
  dropoffAddress: string;
  dropoffPoint: { lat: number; lng: number } | null;
  contactName: string;
  contactPhone: string;
  note: string | null;
};

export type PlaceOrderResult = { ok: true; order: StoreOrder } | { ok: false; code: "closed" | "unavailable" | "out_of_stock" | "needs_option" | "empty" | "failed"; productId?: string };

/** Takes the stock and saves the order (all or nothing). */
export async function placeStoreOrder(db: Db, userId: string, input: PlaceOrderInput): Promise<PlaceOrderResult> {
  const settings = await storeSettings(db);
  if (!settings.open) return { ok: false, code: "closed" };
  const lines = normalizeCart(input.lines);
  if (lines.length === 0) return { ok: false, code: "empty" };

  const { data: sold, error } = await db.rpc("take_store_stock", { items: lines as never });
  if (error || !sold) {
    const [, code, productId] = /(unavailable|out_of_stock|needs_option):([0-9a-f-]+)/.exec(error?.message ?? "") ?? [];
    return { ok: false, code: (code as "unavailable" | "out_of_stock" | "needs_option") ?? "failed", productId };
  }
  const itemsTotal = money(sold.reduce((sum, s) => sum + Number(s.unit_price_usd) * s.quantity, 0));
  const fee = deliveryFee(settings, itemsTotal);
  const { data: order, error: insertError } = await db
    .from("store_orders")
    .insert({
      user_id: userId,
      items_total_usd: itemsTotal,
      delivery_fee_usd: fee,
      total_usd: money(itemsTotal + fee),
      dropoff_district_id: input.dropoffDistrictId,
      dropoff_area_id: input.dropoffAreaId,
      dropoff_address: input.dropoffAddress,
      dropoff_lat: input.dropoffPoint?.lat ?? null,
      dropoff_lng: input.dropoffPoint?.lng ?? null,
      contact_name: input.contactName,
      contact_phone: input.contactPhone,
      note: input.note,
    })
    .select("*")
    .single();
  if (insertError || !order) {
    // Back on the shelf: the order wasn't saved.
    for (const s of sold) {
      if (s.variant_id) {
        const { data: v } = await db.from("store_variants").select("stock").eq("id", s.variant_id).single();
        if (v?.stock !== null && v?.stock !== undefined) await db.from("store_variants").update({ stock: v.stock + s.quantity }).eq("id", s.variant_id);
      }
      const { data: p } = await db.from("store_products").select("stock, sold_count").eq("id", s.product_id).single();
      if (p) {
        await db
          .from("store_products")
          .update({ sold_count: Math.max(0, p.sold_count - s.quantity), ...(!s.variant_id && p.stock !== null ? { stock: p.stock + s.quantity } : {}) })
          .eq("id", s.product_id);
      }
    }
    console.error("[store] order not saved:", insertError?.message);
    return { ok: false, code: "failed" };
  }
  await db.from("store_order_items").insert(
    sold.map((s) => ({
      order_id: order.id,
      product_id: s.product_id,
      variant_id: s.variant_id,
      name_en: s.name_en,
      name_ar: s.name_ar,
      variant_en: s.variant_en,
      variant_ar: s.variant_ar,
      photo_url: s.photo_url,
      unit_price_usd: s.unit_price_usd,
      quantity: s.quantity,
    })),
  );
  return { ok: true, order };
}

/** Cancels an order that hasn't gone out yet, returning its stock. */
export async function cancelStoreOrder(db: Db, order: StoreOrder, by: "customer" | "admin", reason: string | null) {
  if (order.status !== "placed" && order.status !== "confirmed") return false;
  const { data } = await db
    .from("store_orders")
    .update({ status: "cancelled", cancelled_by: by, cancel_reason: reason, updated_at: new Date().toISOString() })
    .eq("id", order.id)
    .in("status", ["placed", "confirmed"])
    .select("id");
  if (!data?.length) return false;
  await db.rpc("return_store_stock", { p_order_id: order.id });
  if (by === "admin") await notifyStoreOrder({ ...order, status: "cancelled" });
  return true;
}

/** The customer hears about their order (the bell and a push). */
export async function notifyStoreOrder(order: Pick<StoreOrder, "id" | "user_id" | "number" | "status">) {
  await notify({ user_id: order.user_id, type: "store_order", payload: { store_order_id: order.id, number: order.number, status: order.status } });
}

/**
 * Sends a prepared order to the riders: an ordinary delivery from the
 * store to the customer, which the first rider within the store's rider
 * fee takes at once. The rider collects the total in cash.
 */
export async function dispatchStoreOrder(db: Db, order: StoreOrder, admin: OrderActor): Promise<{ ok: true; errandOrderId: string; sent: number } | { ok: false; code: string }> {
  if (order.status !== "confirmed") return { ok: false, code: "not_confirmed" };
  const settings = await storeSettings(db);
  if (!settings.pickup_district_id) return { ok: false, code: "no_pickup" };
  const { data: items } = await db.from("store_order_items").select("name_en, variant_en, quantity").eq("order_id", order.id);
  const list = (items ?? []).map((i) => `${i.quantity} × ${i.name_en}${i.variant_en ? ` (${i.variant_en})` : ""}`).join(", ");
  const description = `ouiKnow Store order #${order.number}: ${list}. Collect $${Number(order.total_usd).toFixed(2)} in cash.`.slice(0, 1000);

  // The request goes under the account's own name: a name typed at
  // checkout would otherwise become the account's (and every profile's).
  // Only an account with no name at all borrows it.
  const { data: account } = await db.from("users").select("full_name").eq("id", order.user_id).single();
  const profile = await ensureErrandRequestProfile(db, order.user_id, {
    service: "delivery",
    description,
    pickupDistrictId: settings.pickup_district_id,
    pickupAreaId: settings.pickup_area_id,
    pickupDetail: "ouiKnow Store",
    timing: "asap",
    ...(account?.full_name?.trim() ? {} : { fullName: order.contact_name }),
  });
  if (!profile.ok) return { ok: false, code: profile.code };

  const errand = await errandSettings(db);
  const { data: delivery, error } = await db
    .from("errand_orders")
    .insert({
      seeker_user_id: order.user_id,
      seeker_profile_id: profile.profileId,
      category: "errands",
      service: "delivery",
      description,
      pickup_district_id: settings.pickup_district_id,
      pickup_area_id: settings.pickup_area_id,
      pickup_detail: "ouiKnow Store",
      pickup_place_name: "ouiKnow Store",
      pickup_address: settings.pickup_address,
      pickup_lat: settings.pickup_lat,
      pickup_lng: settings.pickup_lng,
      pickup_contact_name: "ouiKnow Store",
      pickup_contact_phone: settings.pickup_contact_phone,
      dropoff_district_id: order.dropoff_district_id,
      dropoff_area_id: order.dropoff_area_id,
      dropoff_address: order.dropoff_address,
      dropoff_lat: order.dropoff_lat,
      dropoff_lng: order.dropoff_lng,
      dropoff_contact_name: order.contact_name,
      dropoff_contact_phone: order.contact_phone,
      dropoff_instructions: order.note,
      timing: "asap",
      budget_usd: Number(settings.rider_fee_usd),
      auto_accept: true,
      open_until: new Date(Date.now() + openMinutesFor(errand, "errands") * 60_000).toISOString(),
    })
    .select("*")
    .single();
  if (error || !delivery) {
    console.error("[store] delivery not created:", error?.message);
    return { ok: false, code: "failed" };
  }
  const { data: moved } = await db
    .from("store_orders")
    .update({ status: "dispatched", errand_order_id: delivery.id, updated_at: new Date().toISOString() })
    .eq("id", order.id)
    .eq("status", "confirmed")
    .select("id");
  if (!moved?.length) {
    await db.from("errand_orders").update({ status: "cancelled", cancelled_by: "admin", cancel_reason: "Store order changed" }).eq("id", delivery.id);
    return { ok: false, code: "not_confirmed" };
  }
  await logOrderEvent(db, delivery.id, admin, "created", { store_order_id: order.id });
  const sent = await nextWaveOrClose(db, delivery, admin, { quiet: true });
  await notifyStoreOrder({ ...order, status: "dispatched" });
  return { ok: true, errandOrderId: delivery.id, sent };
}

/** A dispatched order is delivered once its delivery is: read when shown, so the two never disagree. */
export function storeOrderStatus(order: Pick<StoreOrder, "status">, deliveryStatus: string | null): StoreOrderStatus {
  if (order.status === "dispatched" && (deliveryStatus === "delivered" || deliveryStatus === "completed")) return "delivered";
  return order.status as StoreOrderStatus;
}


/** Everything the store shows: open or not, delivery fee, sections and live products. */
export async function loadCatalog(db: Db): Promise<Catalog> {
  const [settings, { data: sections }, { data: products }] = await Promise.all([
    storeSettings(db),
    db.from("store_sections").select("id, name_en, name_ar").order("sort_order"),
    db.from("store_products").select("*, store_variants(*)").eq("status", "live").order("sort_order").order("created_at"),
  ]);
  return {
    open: settings.open,
    deliveryFeeUsd: Number(settings.delivery_fee_usd),
    freeDeliveryOverUsd: settings.free_delivery_over_usd === null ? null : Number(settings.free_delivery_over_usd),
    sections: (sections ?? []).map((s) => ({ id: s.id, nameEn: s.name_en, nameAr: s.name_ar })),
    products: withBadges((products ?? []).map((p) => ({
      id: p.id,
      sectionId: p.section_id,
      nameEn: p.name_en,
      nameAr: p.name_ar,
      descriptionEn: p.description_en,
      descriptionAr: p.description_ar,
      priceUsd: Number(p.price_usd),
      compareAtUsd: p.compare_at_usd === null ? null : Number(p.compare_at_usd),
      photoUrls: p.photo_urls,
      stock: p.stock,
      variants: [...p.store_variants]
        .sort((a, b) => a.sort_order - b.sort_order)
        .map((v) => ({ id: v.id, colorEn: v.color_en, colorAr: v.color_ar, colorHex: v.color_hex, photoUrl: v.photo_url, size: v.size, stock: v.stock })),
      soldCount: p.sold_count,
      createdAt: p.created_at,
      bestSeller: p.best_seller,
      badges: [],
    }))),
  };
}

/** Whether Home shows the Store: open, with at least one live product. */
// Asked on every page load; it changes only when an admin opens or stocks the store.

export async function storeIsOpen(): Promise<boolean> {
  return (await storeFlags()).open;
}

/** Whether the bottom bar shows the Store button (switched on in Admin → Store → Settings). */
export async function storeInNav(): Promise<boolean> {
  return (await storeFlags()).inNav;
}

let flagsCache: { at: number; open: boolean; inNav: boolean } | null = null;

async function storeFlags(): Promise<{ open: boolean; inNav: boolean }> {
  if (flagsCache && Date.now() - flagsCache.at < 60_000) return flagsCache;
  const { createAdminClient } = await import("@/lib/supabase/admin");
  const db = createAdminClient();
  const [{ data: settings }, { count }] = await Promise.all([
    db.from("store_settings").select("open, in_nav").eq("id", true).maybeSingle(),
    db.from("store_products").select("id", { count: "exact", head: true }).eq("status", "live"),
  ]);
  flagsCache = { at: Date.now(), open: !!settings?.open && (count ?? 0) > 0, inNav: !!settings?.in_nav };
  return flagsCache;
}
