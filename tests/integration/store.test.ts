import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { admin, cleanupUsers, createUser } from "./helpers";
import { cancelStoreOrder, deliveryFee, dispatchStoreOrder, normalizeCart, placeStoreOrder, storeOrderStatus } from "@/lib/store";

// ouiKnow Store: stock taken at once (all or nothing), the delivery fee,
// cancelling puts stock back, and a prepared order goes out to riders as
// an ordinary delivery from the store to the customer.
describe("store", () => {
  let district: { id: string };
  const products: string[] = [];
  const product = async (fields: Record<string, unknown>) => {
    const { data } = await admin
      .from("store_products")
      .insert({ name_en: "Test item", name_ar: "غرض تجربة", price_usd: 10, status: "live", photo_urls: [], ...fields })
      .select("id")
      .single();
    products.push(data!.id);
    return data!.id;
  };

  beforeAll(async () => {
    district = (await admin.from("locations").select("id").eq("level", "district").limit(1).single()).data!;
    await admin.from("store_settings").update({ open: true, delivery_fee_usd: 3, free_delivery_over_usd: 50, rider_fee_usd: 3, pickup_district_id: district.id }).eq("id", true);
  });
  afterAll(async () => {
    await admin.from("store_settings").update({ open: false, pickup_district_id: null }).eq("id", true);
    if (products.length) await admin.from("store_products").delete().in("id", products);
    await cleanupUsers();
  });

  const order = (lines: { productId: string; quantity: number }[]) => ({
    lines,
    dropoffDistrictId: district.id,
    dropoffAreaId: null,
    dropoffAddress: "Test street, building 4",
    dropoffPoint: null,
    contactName: "Test Customer",
    contactPhone: "03123456",
    note: null,
  });

  it("charges delivery, free over the store's amount", () => {
    expect(deliveryFee({ delivery_fee_usd: 3, free_delivery_over_usd: 50 }, 20)).toBe(3);
    expect(deliveryFee({ delivery_fee_usd: 3, free_delivery_over_usd: 50 }, 50)).toBe(0);
    expect(deliveryFee({ delivery_fee_usd: 3, free_delivery_over_usd: null }, 500)).toBe(3);
    expect(normalizeCart([{ productId: "a", quantity: 2 }, { productId: "a", quantity: 30 }])).toEqual([{ productId: "a", variantId: null, quantity: 20 }]);
  });

  it("takes the stock and prices the order", async () => {
    const customer = await createUser("store-customer");
    const kettle = await product({ price_usd: 25, stock: 5 });
    const mug = await product({ price_usd: 4.5, stock: null });
    const placed = await placeStoreOrder(admin, customer.id, order([{ productId: kettle, quantity: 2 }, { productId: mug, quantity: 1 }]));
    expect(placed.ok).toBe(true);
    if (!placed.ok) return;
    expect(Number(placed.order.items_total_usd)).toBe(54.5);
    expect(Number(placed.order.delivery_fee_usd)).toBe(0);
    expect(Number(placed.order.total_usd)).toBe(54.5);
    expect((await admin.from("store_products").select("stock").eq("id", kettle).single()).data?.stock).toBe(3);
    expect((await admin.from("store_order_items").select("quantity").eq("order_id", placed.order.id)).data).toHaveLength(2);
  });

  it("takes nothing when one item is short, and puts stock back on cancel", async () => {
    const customer = await createUser("store-short");
    const plenty = await product({ stock: 10 });
    const last = await product({ stock: 1 });
    const failed = await placeStoreOrder(admin, customer.id, order([{ productId: plenty, quantity: 3 }, { productId: last, quantity: 2 }]));
    expect(failed).toEqual({ ok: false, code: "out_of_stock", productId: last });
    expect((await admin.from("store_products").select("stock").eq("id", plenty).single()).data?.stock).toBe(10);

    const placed = await placeStoreOrder(admin, customer.id, order([{ productId: plenty, quantity: 3 }]));
    if (!placed.ok) throw new Error("not placed");
    expect(await cancelStoreOrder(admin, placed.order, "customer", null)).toBe(true);
    expect((await admin.from("store_products").select("stock").eq("id", plenty).single()).data?.stock).toBe(10);
    expect(await cancelStoreOrder(admin, { ...placed.order, status: "cancelled" }, "customer", null)).toBe(false);
  });

  it("sends a prepared order to the riders as a delivery to the customer", async () => {
    const customer = await createUser("store-dispatch");
    await admin.from("users").update({ full_name: "Store Customer" }).eq("id", customer.id);
    const item = await product({ stock: null });
    const placed = await placeStoreOrder(admin, customer.id, order([{ productId: item, quantity: 1 }]));
    if (!placed.ok) throw new Error("not placed");
    expect(await dispatchStoreOrder(admin, placed.order, { userId: null, role: "admin" })).toEqual({ ok: false, code: "not_confirmed" });
    await admin.from("store_orders").update({ status: "confirmed" }).eq("id", placed.order.id);
    const sent = await dispatchStoreOrder(admin, { ...placed.order, status: "confirmed" }, { userId: null, role: "admin" });
    expect(sent.ok).toBe(true);
    if (!sent.ok) return;
    const { data: delivery } = await admin.from("errand_orders").select("seeker_user_id, service, auto_accept, budget_usd, dropoff_address, description").eq("id", sent.errandOrderId).single();
    expect(delivery).toMatchObject({ seeker_user_id: customer.id, service: "delivery", auto_accept: true, dropoff_address: "Test street, building 4" });
    expect(Number(delivery!.budget_usd)).toBe(3);
    expect(delivery!.description).toContain("Collect $13.00 in cash");
    const { data: stored } = await admin.from("store_orders").select("status, errand_order_id").eq("id", placed.order.id).single();
    expect(stored).toEqual({ status: "dispatched", errand_order_id: sent.errandOrderId });
    expect(storeOrderStatus({ status: "dispatched" }, "completed")).toBe("delivered");
    // The name typed at checkout doesn't rename the account.
    expect((await admin.from("users").select("full_name").eq("id", customer.id).single()).data?.full_name).toBe("Store Customer");
    expect(storeOrderStatus({ status: "dispatched" }, "on_the_way")).toBe("dispatched");
  });

  it("refuses orders while closed", async () => {
    const customer = await createUser("store-closed");
    const item = await product({});
    await admin.from("store_settings").update({ open: false }).eq("id", true);
    expect(await placeStoreOrder(admin, customer.id, order([{ productId: item, quantity: 1 }]))).toEqual({ ok: false, code: "closed" });
    await admin.from("store_settings").update({ open: true }).eq("id", true);
  });
});
