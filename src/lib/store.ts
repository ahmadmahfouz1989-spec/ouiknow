import type { createAdminClient } from "@/lib/supabase/admin";
import type { Tables } from "@/lib/supabase/database.types";
import { ensureErrandRequestProfile } from "@/lib/job-request-profile";
import { errandSettings, logOrderEvent, nextWaveOrClose, openMinutesFor, type OrderActor } from "@/lib/errand-orders";
import { notify } from "@/lib/push";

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

export type CartLine = { productId: string; quantity: number };

/** Same product twice is one line; quantities within limits. */
export function normalizeCart(lines: CartLine[]): CartLine[] {
  const byId = new Map<string, number>();
  for (const l of lines) byId.set(l.productId, Math.min(MAX_QUANTITY, (byId.get(l.productId) ?? 0) + Math.max(1, Math.floor(l.quantity))));
  return [...byId].map(([productId, quantity]) => ({ productId, quantity })).slice(0, MAX_CART_LINES);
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

export type PlaceOrderResult = { ok: true; order: StoreOrder } | { ok: false; code: "closed" | "unavailable" | "out_of_stock" | "empty" | "failed"; productId?: string };

/** Takes the stock and saves the order (all or nothing). */
export async function placeStoreOrder(db: Db, userId: string, input: PlaceOrderInput): Promise<PlaceOrderResult> {
  const settings = await storeSettings(db);
  if (!settings.open) return { ok: false, code: "closed" };
  const lines = normalizeCart(input.lines);
  if (lines.length === 0) return { ok: false, code: "empty" };

  const { data: sold, error } = await db.rpc("take_store_stock", { items: lines as never });
  if (error || !sold) {
    const [, code, productId] = /(unavailable|out_of_stock):([0-9a-f-]+)/.exec(error?.message ?? "") ?? [];
    return { ok: false, code: (code as "unavailable" | "out_of_stock") ?? "failed", productId };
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
      const { data: p } = await db.from("store_products").select("stock").eq("id", s.product_id).single();
      if (p?.stock !== null && p?.stock !== undefined) await db.from("store_products").update({ stock: p.stock + s.quantity }).eq("id", s.product_id);
    }
    console.error("[store] order not saved:", insertError?.message);
    return { ok: false, code: "failed" };
  }
  await db.from("store_order_items").insert(
    sold.map((s) => ({ order_id: order.id, product_id: s.product_id, name_en: s.name_en, name_ar: s.name_ar, photo_url: s.photo_url, unit_price_usd: s.unit_price_usd, quantity: s.quantity })),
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
  const { data: items } = await db.from("store_order_items").select("name_en, quantity").eq("order_id", order.id);
  const list = (items ?? []).map((i) => `${i.quantity} × ${i.name_en}`).join(", ");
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
  /** null: always available. */
  stock: number | null;
};

export type Catalog = {
  open: boolean;
  deliveryFeeUsd: number;
  freeDeliveryOverUsd: number | null;
  sections: { id: string; nameEn: string; nameAr: string }[];
  products: CatalogProduct[];
};

/** Everything the store shows: open or not, delivery fee, sections and live products. */
export async function loadCatalog(db: Db): Promise<Catalog> {
  const [settings, { data: sections }, { data: products }] = await Promise.all([
    storeSettings(db),
    db.from("store_sections").select("id, name_en, name_ar").order("sort_order"),
    db.from("store_products").select("*").eq("status", "live").order("sort_order").order("created_at"),
  ]);
  return {
    open: settings.open,
    deliveryFeeUsd: Number(settings.delivery_fee_usd),
    freeDeliveryOverUsd: settings.free_delivery_over_usd === null ? null : Number(settings.free_delivery_over_usd),
    sections: (sections ?? []).map((s) => ({ id: s.id, nameEn: s.name_en, nameAr: s.name_ar })),
    products: (products ?? []).map((p) => ({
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
    })),
  };
}

/** Whether Home shows the Store: open, with at least one live product. */
// Asked on every Home load; it changes only when an admin opens or stocks the store.
let storeOpenCache: { at: number; open: boolean } | null = null;

export async function storeIsOpen(): Promise<boolean> {
  if (storeOpenCache && Date.now() - storeOpenCache.at < 60_000) return storeOpenCache.open;
  const { createAdminClient } = await import("@/lib/supabase/admin");
  const db = createAdminClient();
  const [{ data: settings }, { count }] = await Promise.all([
    db.from("store_settings").select("open").eq("id", true).maybeSingle(),
    db.from("store_products").select("id", { count: "exact", head: true }).eq("status", "live"),
  ]);
  const open = !!settings?.open && (count ?? 0) > 0;
  storeOpenCache = { at: Date.now(), open };
  return open;
}
