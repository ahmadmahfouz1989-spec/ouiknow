import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireAdmin } from "@/lib/admin/auth";
import { cancelStoreOrder, dispatchStoreOrder, notifyStoreOrder } from "@/lib/store";

const bodySchema = z.discriminatedUnion("action", [
  // Seen and being prepared.
  z.object({ action: z.literal("confirm") }),
  // Prepared: off to the riders.
  z.object({ action: z.literal("dispatch") }),
  // Delivered some other way (or the delivery wasn't closed in the app).
  z.object({ action: z.literal("delivered") }),
  z.object({ action: z.literal("cancel"), reason: z.string().trim().max(300).optional() }),
]);

/** The team moves a Store order along: confirm, send to riders, mark delivered, or cancel. */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const supabase = await createClient();
  const admin = await requireAdmin(supabase);
  if (!admin) return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  const { id } = await params;
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  const db = createAdminClient();
  const { data: order } = await db.from("store_orders").select("*").eq("id", id).maybeSingle();
  if (!order) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const now = new Date().toISOString();

  switch (parsed.data.action) {
    case "confirm": {
      const { data } = await db.from("store_orders").update({ status: "confirmed", updated_at: now }).eq("id", id).eq("status", "placed").select("id");
      if (!data?.length) return NextResponse.json({ error: "Already moved on", code: "conflict" }, { status: 409 });
      await notifyStoreOrder({ ...order, status: "confirmed" });
      return NextResponse.json({ ok: true });
    }
    case "dispatch": {
      const sent = await dispatchStoreOrder(db, order, { userId: admin.userId, role: "admin" });
      if (!sent.ok) return NextResponse.json({ error: sent.code, code: sent.code }, { status: 409 });
      return NextResponse.json(sent);
    }
    case "delivered": {
      const { data } = await db.from("store_orders").update({ status: "delivered", updated_at: now }).eq("id", id).in("status", ["confirmed", "dispatched"]).select("id");
      if (!data?.length) return NextResponse.json({ error: "Already moved on", code: "conflict" }, { status: 409 });
      await notifyStoreOrder({ ...order, status: "delivered" });
      return NextResponse.json({ ok: true });
    }
    case "cancel": {
      if (!(await cancelStoreOrder(db, order, "admin", parsed.data.reason || null))) {
        return NextResponse.json({ error: "It's with a rider: cancel the delivery from Admin → Orders first", code: "too_late" }, { status: 409 });
      }
      return NextResponse.json({ ok: true });
    }
  }
}
