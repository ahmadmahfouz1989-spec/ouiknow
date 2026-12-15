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
  const since = new Date(Date.now() - VISITOR_DAYS * 86_400_000).toISOString();
  const [journey, { data: admins }, { data: settings }, { data: opens }, { data: signedIn }] = await Promise.all([
    db.rpc("admin_user_journey"),
    db.from("users").select("id, full_name, email").eq("role", "admin").neq("status", "suspended"),
    db.from("journey_settings").select("reminders_enabled, weekly_email").eq("id", true).maybeSingle(),
    // Visitors: every first open of the site or app, signed in or not.
    db.from("app_events").select("anon_id, user_id, platform, props").eq("name", "app_first_open").gte("created_at", since).limit(20000),
    // The phones and browsers that have been used signed in since.
    db.from("app_events").select("anon_id").not("user_id", "is", null).not("anon_id", "is", null).gte("created_at", since).limit(50000),
  ]);
  if (journey.error) return NextResponse.json({ error: journey.error.message }, { status: 500 });

  const rows = (journey.data as unknown as JourneyRow[]) ?? [];
  return NextResponse.json({
    me: admin.userId,
    users: rows.map((r) => ({ ...r, stage: stageOf(r) })),
    admins: (admins ?? []).map((a) => ({ id: a.id, name: a.full_name || a.email || "Admin" })),
    settings: settings ?? { reminders_enabled: true, weekly_email: true },
    visitors: visitorSummary(opens ?? [], new Set((signedIn ?? []).map((e) => e.anon_id))),
  });
}

const VISITOR_DAYS = 30;

export type VisitorSummary = {
  days: number;
  opened: number;
  app: number;
  web: number;
  /** Opened and used ouiKnow signed in at some point since. */
  signedIn: number;
  bySource: { source: string; opened: number; signedIn: number }[];
};

/** First opens over the last 30 days: how many, on what, from where, and how many went on to sign in. */
function visitorSummary(opens: { anon_id: string | null; user_id: string | null; platform: string | null; props: unknown }[], signedInIds: Set<string | null>): VisitorSummary {
  const sources = new Map<string, { opened: number; signedIn: number }>();
  let signedIn = 0;
  let app = 0;
  for (const o of opens) {
    const props = (o.props ?? {}) as Record<string, unknown>;
    const source = typeof props.source === "string" && props.source ? props.source : "direct";
    const converted = !!o.user_id || (!!o.anon_id && signedInIds.has(o.anon_id));
    const row = sources.get(source) ?? { opened: 0, signedIn: 0 };
    row.opened += 1;
    if (converted) {
      row.signedIn += 1;
      signedIn += 1;
    }
    if (o.platform === "app") app += 1;
    sources.set(source, row);
  }
  return {
    days: VISITOR_DAYS,
    opened: opens.length,
    app,
    web: opens.length - app,
    signedIn,
    bySource: [...sources].map(([source, v]) => ({ source, ...v })).sort((a, b) => b.opened - a.opened),
  };
}
