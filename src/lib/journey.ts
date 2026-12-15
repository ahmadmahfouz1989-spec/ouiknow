/**
 * The admin "user journey": how far each person got in the app, and the
 * follow-up lists built from that. Pure (no server imports) so the admin
 * page, its API and the reminder job all read people the same way. Rows
 * come from the admin_user_journey() database function.
 */

export type JourneyProfile = {
  id: string;
  slug: string;
  name_en: string;
  name_ar: string;
  role: "provider" | "seeker";
  status: string;
  moderation: string | null;
  created_at: string;
  updated_at: string;
  has_photo: boolean;
  has_location: boolean;
};

export type JourneyForm = { slug: string; role: string; filled: number; total: number; updated_at: string };

export type FollowupStatus = "to_contact" | "contacted" | "replied" | "not_interested" | "done";
export const FOLLOWUP_STATUSES: FollowupStatus[] = ["to_contact", "contacted", "replied", "not_interested", "done"];

export type JourneyFollowup = {
  status: FollowupStatus;
  assigned_to: string | null;
  note: string | null;
  remind_on: string | null;
  last_contacted_at: string | null;
};

export type JourneyRow = {
  id: string;
  name: string | null;
  email: string | null;
  phone: string | null;
  phone_verified: boolean;
  has_photo: boolean;
  photo_url: string | null;
  has_nationality: boolean;
  language: string | null;
  status: string;
  created_at: string;
  last_seen_at: string | null;
  platform: "app" | "web" | null;
  source: string | null;
  has_app: boolean;
  profiles: JourneyProfile[];
  forms: JourneyForm[];
  sent: number;
  last_message_at: string | null;
  received: number;
  orders: number;
  last_order_at: string | null;
  delivered: number;
  viewed: number;
  views: number;
  views14: number;
  followup: JourneyFollowup | null;
  /** Their area (a district) from sign-up, and its governorate. */
  area_id?: string | null;
  area_en?: string | null;
  area_ar?: string | null;
  governorate_id?: string | null;
  /** Agreed to receive offers and news. */
  offers?: boolean;
  /** "What brings you here?": need or offer a service (intent_at set when answered on that screen). */
  intent?: "need" | "offer" | null;
  intent_at?: string | null;
  /** Latest guided-tour event (tutorial_started / _step_completed / _skipped / _completed), if any. */
  tour?: { last: string; step: string | null; at: string } | null;
};

/** Where someone is, furthest step first. */
export type Stage =
  | "no_basics" // signed up, never finished "About you" (name and phone)
  | "no_profile" // has basics, no service profile, never looked around
  | "draft" // picked "offer a service", never submitted the form
  | "in_review" // submitted, waiting for an admin
  | "rejected" // provider profile turned down
  | "live_quiet" // live provider, nobody has contacted them yet
  | "live_engaged" // live provider who got messages or did jobs
  | "customer_browsing" // looking for help, never contacted anyone
  | "customer_engaged"; // messaged a provider or placed an order

export const STAGES: Stage[] = [
  "no_basics",
  "no_profile",
  "draft",
  "in_review",
  "rejected",
  "live_quiet",
  "live_engaged",
  "customer_browsing",
  "customer_engaged",
];

const DAY = 86_400_000;

export function daysSince(iso: string | null, now = Date.now()): number | null {
  return iso ? Math.floor((now - Date.parse(iso)) / DAY) : null;
}

export const providerProfiles = (r: JourneyRow) => r.profiles.filter((p) => p.role === "provider");
export const isLive = (p: JourneyProfile) => p.status === "active" && p.moderation === "approved";
export const hasBasics = (r: JourneyRow) => !!r.name?.trim() && !!r.phone;

export function stageOf(r: JourneyRow): Stage {
  const providers = providerProfiles(r);
  if (providers.length > 0) {
    if (providers.some(isLive)) return r.received > 0 || r.delivered > 0 ? "live_engaged" : "live_quiet";
    const submitted = providers.filter((p) => p.status !== "draft");
    if (submitted.some((p) => p.moderation === "pending")) return "in_review";
    if (submitted.some((p) => p.moderation === "rejected")) return "rejected";
    return "draft";
  }
  if (r.sent > 0 || r.orders > 0) return "customer_engaged";
  if (r.profiles.some((p) => p.role === "seeker" && p.status !== "draft") || r.viewed > 0) return "customer_browsing";
  return hasBasics(r) ? "no_profile" : "no_basics";
}

/** The provider profile that's furthest from done -- what a follow-up is about. */
export function draftProfile(r: JourneyRow): JourneyProfile | null {
  return providerProfiles(r).find((p) => p.status === "draft") ?? null;
}

/** What's still missing before someone's profile can go live, as message keys. */
export function missingItems(r: JourneyRow): string[] {
  const missing: string[] = [];
  if (!r.name?.trim()) missing.push("name");
  if (!r.phone) missing.push("phone");
  if (!r.has_photo) missing.push("photo");
  const draft = draftProfile(r);
  if (draft) {
    const form = r.forms.find((f) => f.slug === draft.slug && f.role === "provider");
    missing.push(form ? "formUnfinished" : "formNeverOpened");
  }
  return missing;
}

export type ListKey =
  | "all"
  | "in_review"
  | "draft"
  | "no_profile"
  | "live_quiet"
  | "customer_no_contact"
  | "inactive_14"
  | "inactive_30"
  | "web_only"
  | "mine"
  | "remind_due"
  | "contacted";

export const LISTS: ListKey[] = [
  "in_review",
  "draft",
  "no_profile",
  "live_quiet",
  "customer_no_contact",
  "inactive_14",
  "inactive_30",
  "web_only",
  "mine",
  "remind_due",
  "contacted",
];

/** Someone an admin has closed off: left out of the "to contact" lists. */
const closed = (r: JourneyRow) => r.followup?.status === "not_interested" || r.followup?.status === "done";

export function inList(r: JourneyRow, list: ListKey, me: string, now = Date.now()): boolean {
  const stage = stageOf(r);
  const seen = daysSince(r.last_seen_at, now);
  switch (list) {
    case "all":
      return true;
    case "in_review":
      return stage === "in_review";
    case "draft":
      return stage === "draft" && !closed(r);
    case "no_profile":
      // Give people two days before counting them as stuck.
      return (stage === "no_basics" || stage === "no_profile") && (daysSince(r.created_at, now) ?? 0) >= 2 && !closed(r);
    case "live_quiet":
      return stage === "live_quiet" && r.views14 === 0 && !closed(r);
    case "customer_no_contact":
      return stage === "customer_browsing" && !closed(r);
    case "inactive_14":
      return seen !== null && seen >= 14 && seen < 30 && !closed(r);
    case "inactive_30":
      return seen !== null && seen >= 30 && !closed(r);
    case "web_only":
      return !r.has_app && !closed(r);
    case "mine":
      return r.followup?.assigned_to === me && !closed(r);
    case "remind_due":
      return !!r.followup?.remind_on && Date.parse(r.followup.remind_on) <= now && !closed(r);
    case "contacted":
      return r.followup?.status === "contacted" || r.followup?.status === "replied";
  }
}

export type FunnelStep = { key: string; count: number };

export const PROVIDER_STEPS = ["signedUp", "basics", "profileStarted", "submitted", "live", "gotContact", "activeWeek"] as const;
export const CUSTOMER_STEPS = ["signedUp", "basics", "lookedAround", "contacted", "cameBack"] as const;

const seenThisWeek = (r: JourneyRow, now: number) => (daysSince(r.last_seen_at, now) ?? 99) <= 7;

/** How many provider steps someone has reached (1 = only signed up). Steps build on each other. */
export function providerReach(r: JourneyRow, now = Date.now()): number {
  const p = providerProfiles(r);
  const reached = [
    true,
    hasBasics(r),
    p.length > 0,
    p.some((x) => x.status !== "draft"),
    p.some(isLive),
    p.some(isLive) && (r.received > 0 || r.delivered > 0),
    p.some(isLive) && (r.received > 0 || r.delivered > 0) && seenThisWeek(r, now),
  ];
  return countReached(reached);
}

export function customerReach(r: JourneyRow, now = Date.now()): number {
  const looked = r.viewed > 0 || r.sent > 0 || r.orders > 0 || r.profiles.some((p) => p.role === "seeker" && p.status !== "draft");
  const contacted = r.sent > 0 || r.orders > 0;
  return countReached([true, hasBasics(r), looked, contacted, contacted && seenThisWeek(r, now)]);
}

// Basics are optional for the later steps (older accounts skipped them), so
// a later step counts even when an earlier one is missing: the reach is the
// furthest step, and the funnel counts everyone at or past each step.
function countReached(reached: boolean[]): number {
  let furthest = 0;
  reached.forEach((ok, i) => {
    if (ok) furthest = i + 1;
  });
  return furthest;
}

/** Two tracks from the same sign-ups: offering a service, and looking for one. */
export function funnels(rows: JourneyRow[], now = Date.now()): { provider: FunnelStep[]; customer: FunnelStep[] } {
  const prov = rows.map((r) => providerReach(r, now));
  const cust = rows.map((r) => customerReach(r, now));
  return {
    provider: PROVIDER_STEPS.map((key, i) => ({ key, count: prov.filter((n) => n > i).length })),
    customer: CUSTOMER_STEPS.map((key, i) => ({ key, count: cust.filter((n) => n > i).length })),
  };
}

export type TourSummary = { started: number; completed: number; inProgress: number; skipped: number; skippedAt: number[] };

/** The guided tour across everyone: from each person's latest tour event. */
export function tourSummary(rows: JourneyRow[], steps = 5): TourSummary {
  const out: TourSummary = { started: 0, completed: 0, inProgress: 0, skipped: 0, skippedAt: Array(steps).fill(0) };
  for (const r of rows) {
    if (!r.tour) continue;
    out.started++;
    if (r.tour.last === "tutorial_completed") out.completed++;
    else if (r.tour.last === "tutorial_skipped") {
      out.skipped++;
      const at = Number(r.tour.step);
      if (at >= 1 && at <= steps) out.skippedAt[at - 1]++;
    } else out.inProgress++;
  }
  return out;
}

/** wa.me wants digits only, with the country code. Numbers saved the local way (71 123 456, 03 123 456) are Lebanese. */
export function whatsappNumber(phone: string | null): string | null {
  if (!phone) return null;
  let digits = phone.replace(/\D/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (digits.length === 8 && digits.startsWith("0")) digits = `961${digits.slice(1)}`;
  else if (digits.length === 7 || digits.length === 8) digits = `961${digits}`;
  return digits.length >= 9 ? digits : null;
}
