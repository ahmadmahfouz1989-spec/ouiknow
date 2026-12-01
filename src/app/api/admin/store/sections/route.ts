import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireAdmin } from "@/lib/admin/auth";

const bodySchema = z.object({ nameEn: z.string().trim().min(2).max(60), nameAr: z.string().trim().min(2).max(60) });

/** Adds a section of the store (e.g. Home & kitchen). */
export async function POST(request: Request) {
  const supabase = await createClient();
  if (!(await requireAdmin(supabase))) return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Give it an English and an Arabic name" }, { status: 400 });
  const db = createAdminClient();
  const { count } = await db.from("store_sections").select("id", { count: "exact", head: true });
  const { data, error } = await db
    .from("store_sections")
    .insert({ name_en: parsed.data.nameEn, name_ar: parsed.data.nameAr, sort_order: ((count ?? 0) + 1) * 10 })
    .select("id")
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json(data, { status: 201 });
}
