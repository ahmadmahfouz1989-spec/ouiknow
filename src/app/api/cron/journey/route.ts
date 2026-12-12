import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendJourneyReminders, sendWeeklyJourneyEmail } from "@/lib/journey-reminders";

/**
 * The user-journey jobs: automatic "finish your profile" / "get started"
 * reminders, and the admins' Monday email. Call it hourly with
 * `Authorization: Bearer $CRON_SECRET` (a Supabase pg_cron + pg_net job).
 */
async function run(request: Request) {
  const secret = process.env.CRON_SECRET ?? "";
  if (!secret) return NextResponse.json({ error: "CRON_SECRET is not set" }, { status: 503 });
  const given = Buffer.from(request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "");
  const expected = Buffer.from(secret);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const db = createAdminClient();
  const [reminders, weekly] = await Promise.all([sendJourneyReminders(db), sendWeeklyJourneyEmail(db)]);
  return NextResponse.json({ ok: true, reminders, weekly });
}

export const GET = run;
export const POST = run;
