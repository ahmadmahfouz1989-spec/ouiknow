import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireAdmin } from "@/lib/admin/auth";

const bodySchema = z
  .object({ reminders_enabled: z.boolean().optional(), weekly_email: z.boolean().optional() })
  .refine((v) => Object.keys(v).length > 0);

/** Turns the automatic reminders and the weekly email on or off. */
export async function PATCH(request: Request) {
  const supabase = await createClient();
  const admin = await requireAdmin(supabase);
  if (!admin) return NextResponse.json({ error: "Admin access required" }, { status: 403 });

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid" }, { status: 400 });

  const { data, error } = await createAdminClient()
    .from("journey_settings")
    .upsert({ id: true, ...parsed.data, updated_at: new Date().toISOString() }, { onConflict: "id" })
    .select("reminders_enabled, weekly_email")
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ settings: data });
}
