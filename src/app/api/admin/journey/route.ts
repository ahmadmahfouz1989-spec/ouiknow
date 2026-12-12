import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireAdmin } from "@/lib/admin/auth";
import { stageOf, type JourneyRow } from "@/lib/journey";

/** Everyone's journey, the admins to assign follow-ups to, and the reminder settings. */
export async function GET() {
  const supabase = await createClient();
  const admin = await requireAdmin(supabase);
  if (!admin) return NextResponse.json({ error: "Admin access required" }, { status: 403 });

  const db = createAdminClient();
  const [journey, { data: admins }, { data: settings }] = await Promise.all([
    db.rpc("admin_user_journey"),
    db.from("users").select("id, full_name, email").eq("role", "admin").neq("status", "suspended"),
    db.from("journey_settings").select("reminders_enabled, weekly_email").eq("id", true).maybeSingle(),
  ]);
  if (journey.error) return NextResponse.json({ error: journey.error.message }, { status: 500 });

  const rows = (journey.data as unknown as JourneyRow[]) ?? [];
  return NextResponse.json({
    me: admin.userId,
    users: rows.map((r) => ({ ...r, stage: stageOf(r) })),
    admins: (admins ?? []).map((a) => ({ id: a.id, name: a.full_name || a.email || "Admin" })),
    settings: settings ?? { reminders_enabled: true, weekly_email: true },
  });
}
