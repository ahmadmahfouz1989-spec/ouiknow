import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireAdmin } from "@/lib/admin/auth";
import { forgetCategories } from "@/lib/categories";

/** Every category with the words people can search it by. */
export async function GET() {
  const admin = await requireAdmin(await createClient());
  if (!admin) return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  const { data, error } = await createAdminClient().from("categories").select("id, slug, name_en, name_ar, status, search_keywords").order("sort_order");
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ categories: data ?? [] });
}

const bodySchema = z.object({
  id: z.string().uuid(),
  keywords: z.array(z.string().trim().min(1).max(40)).max(80),
});

/** Replaces one category's search words (trimmed, each once). */
export async function PATCH(request: Request) {
  const admin = await requireAdmin(await createClient());
  if (!admin) return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid" }, { status: 400 });
  const seen = new Set<string>();
  const keywords = parsed.data.keywords.filter((k) => {
    const key = k.toLowerCase();
    return !seen.has(key) && !!seen.add(key);
  });
  const { error } = await createAdminClient().from("categories").update({ search_keywords: keywords }).eq("id", parsed.data.id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  forgetCategories();
  return NextResponse.json({ keywords });
}
