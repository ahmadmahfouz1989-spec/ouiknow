import type { createAdminClient } from "@/lib/supabase/admin";
import { notify } from "@/lib/push";

/** Every admin hears of a new Store order (the bell and a push), to prepare it. */
export async function notifyAdminsOfStoreOrder(db: ReturnType<typeof createAdminClient>, order: { id: string; number: number }) {
  const { data: admins } = await db.from("users").select("id").eq("role", "admin").neq("status", "suspended");
  await notify((admins ?? []).map((a) => ({ user_id: a.id, type: "store_order", payload: { store_order_id: order.id, number: order.number, status: "placed", admin: true } })));
}
