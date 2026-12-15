import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireAdmin } from "@/lib/admin/auth";

/** Admin → Store: orders (newest first), every product, sections and settings. */
export async function GET() {
  const supabase = await createClient();
  if (!(await requireAdmin(supabase))) return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  const db = createAdminClient();
  const [{ data: orders }, { data: products }, { data: sections }, { data: settings }] = await Promise.all([
    db.from("store_orders").select("*, store_order_items(name_en, name_ar, variant_en, variant_ar, quantity, unit_price_usd), errand_orders(status, number)").order("created_at", { ascending: false }).limit(100),
    db.from("store_products").select("*, store_variants(*)").order("sort_order").order("created_at"),
    db.from("store_sections").select("*").order("sort_order"),
    db.from("store_settings").select("*").eq("id", true).single(),
  ]);
  return NextResponse.json({ orders: orders ?? [], products: products ?? [], sections: sections ?? [], settings });
}

const money = z.number().min(0).max(100000);
const settingsSchema = z.object({
  open: z.boolean(),
  inNav: z.boolean().optional(),
  deliveryFeeUsd: money,
  freeDeliveryOverUsd: money.nullable(),
  riderFeeUsd: z.number().min(0.5).max(1000),
  pickupDistrictId: z.string().uuid().nullable(),
  pickupAreaId: z.string().uuid().nullable(),
  pickupAddress: z.string().trim().max(300).nullable(),
  pickupContactPhone: z.string().trim().max(30).nullable(),
});

/** The store's settings: open or closed, delivery fee, free-delivery amount, rider fee and pickup place. */
export async function PATCH(request: Request) {
  const supabase = await createClient();
  if (!(await requireAdmin(supabase))) return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  const parsed = settingsSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Check the amounts", field: parsed.error.issues[0]?.path[0] }, { status: 400 });
  const v = parsed.data;
  if (v.open && !v.pickupDistrictId) return NextResponse.json({ error: "Set where riders pick orders up before opening", field: "pickupDistrictId" }, { status: 400 });
  const { error } = await createAdminClient()
    .from("store_settings")
    .update({
      open: v.open,
      ...(v.inNav === undefined ? {} : { in_nav: v.inNav }),
      delivery_fee_usd: v.deliveryFeeUsd,
      free_delivery_over_usd: v.freeDeliveryOverUsd,
      rider_fee_usd: v.riderFeeUsd,
      pickup_district_id: v.pickupDistrictId,
      pickup_area_id: v.pickupAreaId,
      pickup_address: v.pickupAddress || null,
      pickup_contact_phone: v.pickupContactPhone || null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", true);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ ok: true });
}
