import type { createAdminClient } from "@/lib/supabase/admin";
import { notify } from "@/lib/push";
import { sendEmail } from "@/lib/email";
import { inList, stageOf, type JourneyRow } from "@/lib/journey";

type Db = ReturnType<typeof createAdminClient>;

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
// At most this many of each reminder per run, so a backlog goes out gently.
const BATCH = 100;

/** The hour and weekday in Lebanon, where nearly everyone using the app is. */
function beirutNow(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Beirut", hour: "numeric", hourCycle: "h23", weekday: "short" }).formatToParts(now);
  return {
    hour: Number(parts.find((p) => p.type === "hour")?.value ?? 0),
    weekday: parts.find((p) => p.type === "weekday")?.value ?? "",
  };
}

/** Someone an admin has closed off is never reminded automatically. */
async function closedUsers(db: Db, userIds: string[]): Promise<Set<string>> {
  if (userIds.length === 0) return new Set();
  const { data } = await db.from("user_followups").select("user_id").in("user_id", userIds).in("status", ["not_interested", "done"]);
  return new Set((data ?? []).map((r) => r.user_id));
}

/** Claims the reminder (one per person per kind, ever); returns who it's newly claimed for. */
async function claim(db: Db, kind: string, userIds: string[]): Promise<string[]> {
  if (userIds.length === 0) return [];
  const { data } = await db
    .from("journey_reminders")
    .upsert(
      userIds.map((user_id) => ({ user_id, kind })),
      { onConflict: "user_id,kind", ignoreDuplicates: true },
    )
    .select("user_id");
  return (data ?? []).map((r) => r.user_id);
}

/**
 * Two automatic nudges, each sent to a person once, only in the daytime in
 * Lebanon, and never to someone an admin marked not interested or done:
 *   - finish_profile: picked "offer a service" a day or more ago (under a
 *     month) and hasn't touched the form in the last day.
 *   - get_started: made an account two days or more ago (under a month)
 *     and has no profile at all.
 */
export async function sendJourneyReminders(db: Db, now = new Date()) {
  const { data: settings } = await db.from("journey_settings").select("reminders_enabled").eq("id", true).maybeSingle();
  if (settings && !settings.reminders_enabled) return { skipped: "off" };
  const { hour } = beirutNow(now);
  if (hour < 10 || hour >= 20) return { skipped: "night" };

  const t = now.getTime();
  const iso = (ms: number) => new Date(ms).toISOString();

  // finish_profile
  const { data: drafts } = await db
    .from("generic_profiles")
    .select("user_id, created_at, categories(slug), users!generic_profiles_user_id_fkey!inner(status)")
    .eq("role", "provider")
    .eq("status", "draft")
    .eq("users.status", "active")
    .lt("created_at", iso(t - DAY))
    .gt("created_at", iso(t - 30 * DAY))
    .order("created_at", { ascending: false })
    .limit(1000);
  const newestDraft = new Map<string, string>();
  for (const d of drafts ?? []) {
    const slug = (d.categories as { slug: string } | null)?.slug;
    if (slug && !newestDraft.has(d.user_id)) newestDraft.set(d.user_id, slug);
  }
  let draftUsers = [...newestDraft.keys()];
  if (draftUsers.length) {
    const [{ data: busy }, { data: done }, closed] = await Promise.all([
      db.from("user_form_progress").select("user_id").in("user_id", draftUsers).gt("updated_at", iso(t - DAY)),
      db.from("journey_reminders").select("user_id").eq("kind", "finish_profile").in("user_id", draftUsers),
      closedUsers(db, draftUsers),
    ]);
    const skip = new Set([...(busy ?? []).map((r) => r.user_id), ...(done ?? []).map((r) => r.user_id), ...closed]);
    draftUsers = draftUsers.filter((id) => !skip.has(id)).slice(0, BATCH);
  }
  const finish = await claim(db, "finish_profile", draftUsers);
  if (finish.length) {
    await notify(finish.map((user_id) => ({ user_id, type: "reminder", payload: { kind: "finish_profile", category_slug: newestDraft.get(user_id)!, role: "provider" } })));
  }

  // get_started
  const { data: fresh } = await db
    .from("users")
    .select("id, generic_profiles!generic_profiles_user_id_fkey(id)")
    .eq("status", "active")
    .is("role", null)
    .lt("created_at", iso(t - 2 * DAY))
    .gt("created_at", iso(t - 30 * DAY))
    .limit(1000);
  let emptyUsers = (fresh ?? []).filter((u) => (u.generic_profiles as unknown[]).length === 0).map((u) => u.id);
  if (emptyUsers.length) {
    const [{ data: done }, closed] = await Promise.all([
      db.from("journey_reminders").select("user_id").eq("kind", "get_started").in("user_id", emptyUsers),
      closedUsers(db, emptyUsers),
    ]);
    const skip = new Set([...(done ?? []).map((r) => r.user_id), ...closed]);
    emptyUsers = emptyUsers.filter((id) => !skip.has(id)).slice(0, BATCH);
  }
  const started = await claim(db, "get_started", emptyUsers);
  if (started.length) await notify(started.map((user_id) => ({ user_id, type: "reminder", payload: { kind: "get_started" } })));

  const logged = [
    ...finish.map((user_id) => ({ user_id, kind: "reminder", detail: `finish_profile:${newestDraft.get(user_id)}` })),
    ...started.map((user_id) => ({ user_id, kind: "reminder", detail: "get_started" })),
  ];
  if (logged.length) await db.from("user_followup_events").insert(logged);

  return { finish_profile: finish.length, get_started: started.length };
}

const pick = (lang: string | null, en: string, ar: string) => (lang === "ar" ? ar : en);

/**
 * Monday morning (Lebanon time), once a week: each admin gets the week's
 * new sign-ups and how many people sit in each follow-up list.
 */
export async function sendWeeklyJourneyEmail(db: Db, now = new Date()) {
  const { data: settings } = await db.from("journey_settings").select("weekly_email, last_weekly_email_at").eq("id", true).maybeSingle();
  if (!settings?.weekly_email) return { skipped: "off" };
  const { hour, weekday } = beirutNow(now);
  if (weekday !== "Mon" || hour < 9) return { skipped: "not_monday_morning" };
  if (settings.last_weekly_email_at && now.getTime() - Date.parse(settings.last_weekly_email_at) < 6 * DAY) return { skipped: "sent" };

  // Claim the week first, so two runs at once can't both send.
  const { data: claimed } = await db
    .from("journey_settings")
    .update({ last_weekly_email_at: now.toISOString() })
    .eq("id", true)
    .or(`last_weekly_email_at.is.null,last_weekly_email_at.lt.${new Date(now.getTime() - 6 * DAY).toISOString()}`)
    .select("id");
  if (!claimed?.length) return { skipped: "sent" };

  const [{ data: journey }, { data: admins }] = await Promise.all([
    db.rpc("admin_user_journey"),
    db.from("users").select("id, email, preferred_language").eq("role", "admin").neq("status", "suspended"),
  ]);
  const rows = (journey as unknown as JourneyRow[]) ?? [];
  const t = now.getTime();
  const newUsers = rows.filter((r) => t - Date.parse(r.created_at) < 7 * DAY);
  const newLive = rows.filter((r) => stageOf(r) === "live_quiet" || stageOf(r) === "live_engaged").filter((r) =>
    r.profiles.some((p) => p.role === "provider" && p.status === "active" && t - Date.parse(p.updated_at) < 7 * DAY),
  );
  const origin = (process.env.APP_URL || "https://oui-know.com").replace(/\/+$/, "");

  let sent = 0;
  for (const a of admins ?? []) {
    if (!a.email) continue;
    const lang = a.preferred_language;
    const count = (list: Parameters<typeof inList>[1]) => rows.filter((r) => inList(r, list, a.id, t)).length;
    const lines: [string, string, number][] = [
      ["New sign-ups this week", "تسجيلات جديدة هذا الأسبوع", newUsers.length],
      ["Providers who went live or updated", "مقدمو خدمات أصبحوا ظاهرين أو حدّثوا", newLive.length],
      ["Waiting for your review", "بانتظار مراجعتك", count("in_review")],
      ["Started a provider profile, didn't finish", "بدأوا ملف مقدم خدمة ولم يكملوه", count("draft")],
      ["Signed up, no profile yet", "سجّلوا بدون ملف بعد", count("no_profile")],
      ["Live, but nobody contacted them (14 days)", "ظاهرون لكن لم يتواصل معهم أحد (14 يومًا)", count("live_quiet")],
      ["Looking for help, never contacted anyone", "يبحثون عن خدمة ولم يتواصلوا مع أحد", count("customer_no_contact")],
      ["Follow-ups due", "متابعات مستحقة", count("remind_due")],
    ];
    const html =
      `<p><strong>${pick(lang, "Your weekly user journey", "ملخص رحلة المستخدمين الأسبوعي")}</strong></p>` +
      `<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;border-collapse:collapse">` +
      lines
        .map(([en, ar, n]) => `<tr><td style="padding:6px 0;border-bottom:1px solid #eee">${pick(lang, en, ar)}</td><td style="padding:6px 0;border-bottom:1px solid #eee;text-align:end;font-weight:700">${n}</td></tr>`)
        .join("") +
      `</table><p style="margin-top:20px"><a href="${origin}/${lang === "ar" ? "ar" : "en"}/admin/journey" style="color:#ee4f26;font-weight:700">${pick(lang, "Open the journey page", "افتح صفحة رحلة المستخدمين")}</a></p>`;
    if (await sendEmail(a.email, pick(lang, "ouiKnow: who to follow up this week", "ouiKnow: من تتابع هذا الأسبوع"), html)) sent++;
  }
  return { sent };
}
