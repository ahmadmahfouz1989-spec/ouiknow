import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireAdmin } from "@/lib/admin/auth";

/** Admin → Specializations: requests (waiting first) and every category's subcategories. */
export async function GET() {
  const supabase = await createClient();
  if (!(await requireAdmin(supabase))) return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  const db = createAdminClient();
  const [{ data: pending }, { data: reviewed }, { data: categories }, { data: subcategories }] = await Promise.all([
    db
      .from("specialization_requests")
      .select("id, name, note, status, created_at, reviewed_at, user_id, category_id, users!specialization_requests_user_id_fkey(full_name)")
      .eq("status", "pending")
      .order("created_at"),
    db
      .from("specialization_requests")
      .select("id, name, note, status, created_at, reviewed_at, user_id, category_id, users!specialization_requests_user_id_fkey(full_name), subcategories(name_en)")
      .neq("status", "pending")
      .order("reviewed_at", { ascending: false })
      .limit(30),
    db.from("categories").select("id, slug, name_en, name_ar, status").order("sort_order"),
    db.from("subcategories").select("id, category_id, slug, name_en, name_ar, status, sort_order").order("sort_order").order("created_at"),
  ]);
  const shape = (r: NonNullable<typeof reviewed>[number] | NonNullable<typeof pending>[number]) => ({
    id: r.id,
    name: r.name,
    note: r.note,
    status: r.status,
    createdAt: r.created_at,
    reviewedAt: r.reviewed_at,
    userId: r.user_id,
    categoryId: r.category_id,
    requester: r.users?.full_name ?? null,
    addedAs: "subcategories" in r ? (r.subcategories?.name_en ?? null) : null,
  });
  return NextResponse.json({
    pending: (pending ?? []).map(shape),
    reviewed: (reviewed ?? []).map(shape),
    categories: (categories ?? []).map((c) => ({
      ...c,
      subcategories: (subcategories ?? []).filter((s) => s.category_id === c.id),
    })),
  });
}
