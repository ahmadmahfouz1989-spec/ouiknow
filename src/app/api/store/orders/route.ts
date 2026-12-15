import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireActiveUser } from "@/lib/session";
import { isPhoneNumber, westernDigits } from "@/lib/phone-format";
import { lebanonPoint } from "@/lib/place-input";
import { MAX_CART_LINES, MAX_QUANTITY, placeStoreOrder } from "@/lib/store";
import { notifyAdminsOfStoreOrder } from "@/lib/admin/store-notify";

const bodySchema = z.object({
  lines: z.array(z.object({ productId: z.string().uuid(), variantId: z.string().uuid().nullable().optional(), quantity: z.number().int().min(1).max(MAX_QUANTITY) })).min(1).max(MAX_CART_LINES),
  dropoffDistrictId: z.string().uuid(),
  dropoffAreaId: z.string().uuid().nullable().optional(),
  dropoffAddress: z.string().trim().min(3).max(300),
  dropoffPoint: z.object({ lat: z.number(), lng: z.number() }).nullable().optional(),
  contactName: z.string().trim().min(2).max(80),
  contactPhone: z.string().trim().max(30).transform(westernDigits).refine(isPhoneNumber),
  note: z.string().trim().max(500).optional(),
});

/** Places a Store order: cash on delivery, stock taken at once. */
export async function POST(request: Request) {
  const supabase = await createClient();
  const user = await requireActiveUser(supabase);
  if (!user) return NextResponse.json({ error: "Not authenticated", code: "auth" }, { status: 401 });
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    const field = String(parsed.error.issues[0]?.path[0] ?? "");
    return NextResponse.json({ error: "Check your details", code: "invalid", field }, { status: 400 });
  }
  const v = parsed.data;
  const db = createAdminClient();
  // The area must be in the district.
  const { data: places } = await db.from("locations").select("id, level, parent_location_id").in("id", [v.dropoffDistrictId, v.dropoffAreaId].filter((x): x is string => !!x));
  const district = places?.find((l) => l.id === v.dropoffDistrictId && l.level === "district");
  const area = v.dropoffAreaId ? places?.find((l) => l.id === v.dropoffAreaId && l.level === "area" && l.parent_location_id === v.dropoffDistrictId) : null;
  if (!district) return NextResponse.json({ error: "Choose your area", code: "invalid", field: "dropoffDistrictId" }, { status: 400 });

  const placed = await placeStoreOrder(db, user.id, {
    lines: v.lines,
    dropoffDistrictId: v.dropoffDistrictId,
    dropoffAreaId: area?.id ?? null,
    dropoffAddress: v.dropoffAddress,
    dropoffPoint: v.dropoffPoint ? lebanonPoint(v.dropoffPoint) : null,
    contactName: v.contactName,
    contactPhone: v.contactPhone,
    note: v.note || null,
  });
  if (!placed.ok) {
    const status = placed.code === "closed" ? 409 : placed.code === "failed" ? 500 : 409;
    return NextResponse.json({ error: placed.code, code: placed.code, productId: placed.productId ?? null }, { status });
  }
  await notifyAdminsOfStoreOrder(db, placed.order);
  return NextResponse.json({ order: { id: placed.order.id, number: placed.order.number } }, { status: 201 });
}
