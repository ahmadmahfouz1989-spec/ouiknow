import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireAdmin } from "@/lib/admin/auth";
import { forgetSubcategories } from "@/lib/subcategories";

// The code (slug) never changes: profiles and orders store it.
const bodySchema = z
  .object({
    nameEn: z.string().trim().min(2).max(60).optional(),
    nameAr: z.string().trim().min(2).max(60).optional(),
    status: z.enum(["live", "hidden"]).optional(),
    sortOrder: z.number().int().min(0).max(100000).optional(),
  })
  .refine((v) => Object.values(v).some((x) => x !== undefined));

/** Renames a subcategory, hides or shows it again, or moves it in the list. */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const supabase = await createClient();
  if (!(await requireAdmin(supabase))) return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  const { id } = await params;
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Nothing to change" }, { status: 400 });
  const v = parsed.data;
  const { error } = await createAdminClient()
    .from("subcategories")
    .update({
      ...(v.nameEn && { name_en: v.nameEn }),
      ...(v.nameAr && { name_ar: v.nameAr }),
      ...(v.status && { status: v.status }),
      ...(v.sortOrder !== undefined && { sort_order: v.sortOrder }),
    })
    .eq("id", id);
  forgetSubcategories();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
