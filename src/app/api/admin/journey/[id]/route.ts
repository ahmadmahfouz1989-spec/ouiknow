import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireAdmin } from "@/lib/admin/auth";
import { FOLLOWUP_STATUSES } from "@/lib/journey";

type Params = { params: Promise<{ id: string }> };

const idSchema = z.string().uuid();

/** One person's whole story: account, profiles, activity and the follow-up log. */
export async function GET(_request: Request, { params }: Params) {
  const supabase = await createClient();
  const admin = await requireAdmin(supabase);
  if (!admin) return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  const { id } = await params;
  if (!idSchema.safeParse(id).success) return NextResponse.json({ error: "invalid" }, { status: 400 });

  const db = createAdminClient();
  const [user, profiles, forms, firstSent, lastSent, sentCount, orders, points, referral, referredCount, followup, events, reminders, devices, admins] =
    await Promise.all([
      db
        .from("users")
        .select("id, full_name, email, phone, contact_phone, nationality, preferred_language, created_at, last_seen_at, last_seen_platform, signup_source, photo_url, phone_verified_at, email_verified_at, status")
        .eq("id", id)
        .maybeSingle(),
      db
        .from("generic_profiles")
        .select("id, role, status, moderation_status, created_at, updated_at, headline, categories(slug, name_en, name_ar)")
        .eq("user_id", id)
        .order("created_at"),
      db.from("user_form_progress").select("category_slug, role, filled, total, started_at, updated_at").eq("user_id", id),
      db.from("generic_messages").select("created_at").eq("sender_id", id).order("created_at").limit(1).maybeSingle(),
      db.from("generic_messages").select("created_at").eq("sender_id", id).order("created_at", { ascending: false }).limit(1).maybeSingle(),
      db.from("generic_messages").select("id", { count: "exact", head: true }).eq("sender_id", id),
      db.from("errand_orders").select("id, number, status, category, created_at").eq("seeker_user_id", id).order("created_at", { ascending: false }).limit(10),
      db.from("points_ledger").select("points, kind, created_at").eq("user_id", id).order("created_at", { ascending: false }).limit(200),
      db.from("referrals").select("referrer_user_id, created_at, users!referrals_referrer_user_id_fkey(full_name)").eq("referred_user_id", id).maybeSingle(),
      db.from("referrals").select("referred_user_id", { count: "exact", head: true }).eq("referrer_user_id", id),
      db.from("user_followups").select("status, assigned_to, note, remind_on, last_contacted_at, updated_at").eq("user_id", id).maybeSingle(),
      db
        .from("user_followup_events")
        .select("id, kind, detail, created_at, admin_id")
        .eq("user_id", id)
        .order("created_at", { ascending: false })
        .limit(50),
      db.from("journey_reminders").select("kind, sent_at").eq("user_id", id),
      db.from("native_push_tokens").select("platform, updated_at").eq("user_id", id),
      db.from("users").select("id, full_name, email").eq("role", "admin"),
    ]);
  const adminName = new Map((admins.data ?? []).map((a) => [a.id, a.full_name || a.email || null]));

  if (!user.data) return NextResponse.json({ error: "not_found" }, { status: 404 });

  const pointRows = points.data ?? [];
  return NextResponse.json({
    user: user.data,
    profiles: profiles.data ?? [],
    forms: forms.data ?? [],
    messages: { count: sentCount.count ?? 0, first_at: firstSent.data?.created_at ?? null, last_at: lastSent.data?.created_at ?? null },
    orders: orders.data ?? [],
    points: { total: pointRows.reduce((sum, p) => sum + p.points, 0), first_at: pointRows.at(-1)?.created_at ?? null },
    referral: referral.data
      ? { by: (referral.data.users as { full_name: string | null } | null)?.full_name ?? null, at: referral.data.created_at }
      : null,
    referred: referredCount.count ?? 0,
    followup: followup.data,
    events: (events.data ?? []).map((e) => ({
      id: e.id,
      kind: e.kind,
      // An assignment names the admin it went to, not their id.
      detail: e.kind === "assign" && e.detail ? (adminName.get(e.detail) ?? e.detail) : e.detail,
      created_at: e.created_at,
      admin: e.admin_id ? (adminName.get(e.admin_id) ?? null) : null,
    })),
    reminders: reminders.data ?? [],
    devices: devices.data ?? [],
  });
}

const patchSchema = z
  .object({
    status: z.enum(FOLLOWUP_STATUSES as [string, ...string[]]).optional(),
    assigned_to: z.string().uuid().nullable().optional(),
    note: z.string().trim().max(2000).nullable().optional(),
    remind_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  })
  .refine((v) => Object.keys(v).length > 0);

/** Changes the follow-up (status, who has it, note, reminder date) and logs what changed. */
export async function PATCH(request: Request, { params }: Params) {
  const supabase = await createClient();
  const admin = await requireAdmin(supabase);
  if (!admin) return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  const { id } = await params;
  if (!idSchema.safeParse(id).success) return NextResponse.json({ error: "invalid" }, { status: 400 });

  const parsed = patchSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid" }, { status: 400 });
  const change = parsed.data;

  const db = createAdminClient();
  if (change.assigned_to) {
    const { data: assignee } = await db.from("users").select("role, full_name, email").eq("id", change.assigned_to).maybeSingle();
    if (assignee?.role !== "admin") return NextResponse.json({ error: "not_an_admin" }, { status: 400 });
  }
  const { data: before } = await db.from("user_followups").select("status, assigned_to, note, remind_on").eq("user_id", id).maybeSingle();

  const { data: saved, error } = await db
    .from("user_followups")
    .upsert(
      { user_id: id, ...change, note: change.note === undefined ? undefined : change.note || null, updated_by: admin.userId, updated_at: new Date().toISOString() },
      { onConflict: "user_id" },
    )
    .select("status, assigned_to, note, remind_on, last_contacted_at, updated_at")
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const events: { user_id: string; admin_id: string; kind: string; detail: string | null }[] = [];
  if (change.status !== undefined && change.status !== before?.status) events.push({ user_id: id, admin_id: admin.userId, kind: "status", detail: change.status });
  if (change.assigned_to !== undefined && change.assigned_to !== (before?.assigned_to ?? null))
    events.push({ user_id: id, admin_id: admin.userId, kind: "assign", detail: change.assigned_to });
  if (change.note !== undefined && (change.note || null) !== (before?.note ?? null) && change.note)
    events.push({ user_id: id, admin_id: admin.userId, kind: "note", detail: change.note });
  if (events.length) await db.from("user_followup_events").insert(events);

  return NextResponse.json({ followup: saved });
}
