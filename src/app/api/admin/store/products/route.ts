import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireAdmin } from "@/lib/admin/auth";
import { productSchema, productRow, saveVariants } from "@/lib/validation/store";

/** Adds a product (a draft until it's switched live). */
export async function POST(request: Request) {
  const supabase = await createClient();
  const admin = await requireAdmin(supabase);
  if (!admin) return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  const parsed = productSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return NextResponse.json({ error: issue?.message ?? "Check the product", field: issue?.path[0] }, { status: 400 });
  }
  const db = createAdminClient();
  const { data, error } = await db.from("store_products").insert(productRow(parsed.data)).select("id").single();
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  const variantError = await saveVariants(db, data.id, parsed.data.variants);
  if (variantError) return NextResponse.json({ error: variantError, id: data.id }, { status: 400 });
  return NextResponse.json(data, { status: 201 });
}
