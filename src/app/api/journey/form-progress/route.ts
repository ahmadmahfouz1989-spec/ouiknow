import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireActiveUser } from "@/lib/session";
import { getCategories } from "@/lib/categories";

const bodySchema = z.object({
  // useFormDraft's key: form-draft:<service>:<role>:<profile id or "new">
  key: z.string().max(200),
  filled: z.array(z.string().max(60)).max(100),
  total: z.number().int().min(0).max(200),
});

const KEY = /^form-draft:([a-z0-9-]+):(provider|seeker):[\w-]+$/;

/**
 * How far someone got in a profile form (which answers are filled in), for
 * the admin journey page. Kept only while that profile isn't finished yet:
 * editing a live profile isn't "stopping halfway".
 */
export async function POST(request: Request) {
  const supabase = await createClient();
  const user = await requireActiveUser(supabase);
  if (!user) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid" }, { status: 400 });
  const match = KEY.exec(parsed.data.key);
  if (!match) return NextResponse.json({ error: "invalid" }, { status: 400 });
  const [, slug, role] = match;

  const category = (await getCategories()).find((c) => c.slug === slug);
  if (!category) return NextResponse.json({ error: "invalid" }, { status: 400 });

  const db = createAdminClient();
  const { data: profile } = await db
    .from("generic_profiles")
    .select("status")
    .eq("user_id", user.id)
    .eq("category_id", category.id)
    .eq("role", role)
    .maybeSingle();
  if (profile && profile.status !== "draft") return NextResponse.json({ ok: true, kept: false });

  const { error } = await db.from("user_form_progress").upsert(
    {
      user_id: user.id,
      category_slug: slug,
      role,
      filled: parsed.data.filled,
      total: parsed.data.total,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id,category_slug,role" },
  );
  if (error) return NextResponse.json({ error: "save_failed" }, { status: 500 });
  return NextResponse.json({ ok: true, kept: true });
}
