import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireAdmin } from "@/lib/admin/auth";
import { productSchema, productRow, saveVariants } from "@/lib/validation/store";

/** Edits a product: details, price, stock, photos, and live / hidden. */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const supabase = await createClient();
  if (!(await requireAdmin(supabase))) return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  const { id } = await params;
  const parsed = productSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return NextResponse.json({ error: issue?.message ?? "Check the product", field: issue?.path[0] }, { status: 400 });
  }
  const db = createAdminClient();
  const { error } = await db
    .from("store_products")
    .update({ ...productRow(parsed.data), updated_at: new Date().toISOString() })
    .eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  const variantError = await saveVariants(db, id, parsed.data.variants);
  if (variantError) return NextResponse.json({ error: variantError }, { status: 400 });
  return NextResponse.json({ ok: true });
}
