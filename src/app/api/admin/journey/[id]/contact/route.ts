import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireAdmin } from "@/lib/admin/auth";

type Params = { params: Promise<{ id: string }> };

const bodySchema = z.object({
  kind: z.enum(["whatsapp", "call"]),
  detail: z.string().trim().max(2000).optional(),
});

/**
 * Logs that an admin reached out (opened WhatsApp or called). Someone not
 * contacted before moves to "contacted"; a later status is left alone.
 */
export async function POST(request: Request, { params }: Params) {
  const supabase = await createClient();
  const admin = await requireAdmin(supabase);
  if (!admin) return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) return NextResponse.json({ error: "invalid" }, { status: 400 });

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid" }, { status: 400 });

  const db = createAdminClient();
  const now = new Date().toISOString();
  const { data: before } = await db.from("user_followups").select("status").eq("user_id", id).maybeSingle();
  const status = !before || before.status === "to_contact" ? "contacted" : before.status;

  const [{ data: saved, error }] = await Promise.all([
    db
      .from("user_followups")
      .upsert({ user_id: id, status, last_contacted_at: now, updated_by: admin.userId, updated_at: now }, { onConflict: "user_id" })
      .select("status, assigned_to, note, remind_on, last_contacted_at, updated_at")
      .single(),
    db.from("user_followup_events").insert({ user_id: id, admin_id: admin.userId, kind: parsed.data.kind, detail: parsed.data.detail || null }),
  ]);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ followup: saved });
}
