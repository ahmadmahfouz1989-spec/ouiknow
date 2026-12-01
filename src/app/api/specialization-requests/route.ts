import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireActiveUser } from "@/lib/session";
import { containsContactInfo } from "@/lib/content-filter";

const bodySchema = z.object({
  categorySlug: z.string().min(1).max(40),
  name: z.string().trim().min(2).max(80),
  note: z.string().trim().max(300).optional(),
});

// Enough for anyone honest; stops one account flooding the admins.
const MAX_PENDING = 5;

/** "Can't find yours?": a provider asks for a specialization the category doesn't list yet. */
export async function POST(request: Request) {
  const supabase = await createClient();
  const user = await requireActiveUser(supabase);
  if (!user) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Name it in a few words" }, { status: 400 });
  const { categorySlug, name, note } = parsed.data;
  if (containsContactInfo(name) || (note && containsContactInfo(note))) {
    return NextResponse.json({ error: "No phone numbers or links" }, { status: 400 });
  }

  const db = createAdminClient();
  const { data: category } = await db.from("categories").select("id").eq("slug", categorySlug).maybeSingle();
  if (!category) return NextResponse.json({ error: "Unknown category" }, { status: 404 });

  const { count } = await db.from("specialization_requests").select("id", { count: "exact", head: true }).eq("user_id", user.id).eq("status", "pending");
  if ((count ?? 0) >= MAX_PENDING) return NextResponse.json({ error: "Wait for your earlier requests" }, { status: 429 });

  // The same name asked twice in one category is one request.
  const { data: pending } = await db
    .from("specialization_requests")
    .select("id, name")
    .eq("user_id", user.id)
    .eq("category_id", category.id)
    .eq("status", "pending");
  const same = (pending ?? []).find((r) => r.name.toLowerCase() === name.toLowerCase());
  if (same) return NextResponse.json({ id: same.id });

  const { data, error } = await db
    .from("specialization_requests")
    .insert({ user_id: user.id, category_id: category.id, name, note: note || null })
    .select("id")
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ id: data.id }, { status: 201 });
}
