import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireAdmin } from "@/lib/admin/auth";
import { createSubcategory } from "@/lib/admin/specializations";

const bodySchema = z.object({
  categoryId: z.string().uuid(),
  nameEn: z.string().trim().min(2).max(60),
  nameAr: z.string().trim().min(2).max(60),
});

/** Adds a subcategory to a category. */
export async function POST(request: Request) {
  const supabase = await createClient();
  if (!(await requireAdmin(supabase))) return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Give it an English and an Arabic name (2 to 60 letters)" }, { status: 400 });
  try {
    const created = await createSubcategory(createAdminClient(), parsed.data.categoryId, parsed.data.nameEn, parsed.data.nameAr);
    return NextResponse.json(created, { status: 201 });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
