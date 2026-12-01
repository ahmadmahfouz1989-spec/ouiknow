import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireActiveUser } from "@/lib/session";
import { cancelStoreOrder } from "@/lib/store";

/** The customer cancels their order, while it hasn't gone out to a rider yet. */
export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const supabase = await createClient();
  const user = await requireActiveUser(supabase);
  if (!user) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  const { id } = await params;
  const db = createAdminClient();
  const { data: order } = await db.from("store_orders").select("*").eq("id", id).eq("user_id", user.id).maybeSingle();
  if (!order) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (!(await cancelStoreOrder(db, order, "customer", null))) return NextResponse.json({ error: "Already on its way", code: "too_late" }, { status: 409 });
  return NextResponse.json({ ok: true });
}
