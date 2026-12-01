import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireAdmin } from "@/lib/admin/auth";
import { createSubcategory, grantSubcategory } from "@/lib/admin/specializations";
import { notify } from "@/lib/push";

const bodySchema = z.discriminatedUnion("action", [
  // A new subcategory, under the names the admin settled on.
  z.object({ action: z.literal("approve"), nameEn: z.string().trim().min(2).max(60), nameAr: z.string().trim().min(2).max(60) }),
  // It's one the category already has (under another name).
  z.object({ action: z.literal("link"), subcategoryId: z.string().uuid() }),
  z.object({ action: z.literal("reject") }),
]);

/** Approves a specialization request (new or existing subcategory) or turns it down; the provider is told either way. */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const supabase = await createClient();
  const admin = await requireAdmin(supabase);
  if (!admin) return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  const { id } = await params;
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Give it an English and an Arabic name" }, { status: 400 });
  const v = parsed.data;

  const db = createAdminClient();
  const { data: req } = await db
    .from("specialization_requests")
    .select("id, user_id, category_id, name, status, categories(slug)")
    .eq("id", id)
    .maybeSingle();
  if (!req || !req.categories) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (req.status !== "pending") return NextResponse.json({ error: "Already reviewed" }, { status: 409 });
  const who = { userId: req.user_id, categoryId: req.category_id, categorySlug: req.categories.slug, name: req.name };
  const reviewed = { reviewed_by: admin.userId, reviewed_at: new Date().toISOString() };

  if (v.action === "reject") {
    await db.from("specialization_requests").update({ status: "rejected", ...reviewed }).eq("id", id).eq("status", "pending");
    await notify({ user_id: req.user_id, type: "specialization_rejected", payload: { category_slug: who.categorySlug, name: req.name } });
    return NextResponse.json({ ok: true });
  }

  let subcategory: { id: string; slug: string; name_en: string } | null = null;
  if (v.action === "link") {
    const { data } = await db.from("subcategories").select("id, slug, name_en").eq("id", v.subcategoryId).eq("category_id", req.category_id).maybeSingle();
    subcategory = data;
    if (!subcategory) return NextResponse.json({ error: "Pick one of this category's subcategories" }, { status: 400 });
  } else {
    try {
      const created = await createSubcategory(db, req.category_id, v.nameEn, v.nameAr);
      subcategory = { ...created, name_en: v.nameEn };
    } catch (e) {
      return NextResponse.json({ error: (e as Error).message }, { status: 500 });
    }
  }

  // Other providers who asked for the same thing are answered too.
  const { data: same } = await db
    .from("specialization_requests")
    .select("id, user_id, name")
    .eq("category_id", req.category_id)
    .eq("status", "pending")
    .neq("id", id);
  const alike = (same ?? []).filter((r) => r.name.trim().toLowerCase() === req.name.trim().toLowerCase());
  await db
    .from("specialization_requests")
    .update({ status: "approved", subcategory_id: subcategory.id, ...reviewed })
    .in("id", [id, ...alike.map((r) => r.id)])
    .eq("status", "pending");
  for (const r of [{ user_id: req.user_id, name: req.name }, ...alike]) {
    // Named in their own words, in whatever language they asked.
    await grantSubcategory(db, { ...who, userId: r.user_id, name: r.name }, subcategory.slug);
  }
  return NextResponse.json({ ok: true, subcategoryId: subcategory.id });
}
