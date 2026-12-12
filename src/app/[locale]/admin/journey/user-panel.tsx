"use client";

import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { ui } from "@/lib/ui";
import { getJson, request } from "@/lib/request";
import { draftProfile, FOLLOWUP_STATUSES, isLive, missingItems, whatsappNumber, type JourneyFollowup, type Stage } from "@/lib/journey";
import { whatsappTemplate } from "@/lib/journey-templates";
import type { Admin, Row } from "./page";

export function stageTone(stage: Stage): "success" | "warning" | "danger" | "secondary" | "accent" | "berry" {
  switch (stage) {
    case "live_engaged":
    case "customer_engaged":
      return "success";
    case "live_quiet":
    case "customer_browsing":
      return "secondary";
    case "in_review":
      return "accent";
    case "rejected":
      return "danger";
    case "draft":
      return "warning";
    default:
      return "berry";
  }
}

/** The service and link a follow-up message is about. */
function messageContext(row: Row, origin: string) {
  const lang = row.language === "ar" ? "ar" : "en";
  const draft = draftProfile(row);
  const live = row.profiles.find((p) => p.role === "provider" && isLive(p));
  const rejected = row.profiles.find((p) => p.role === "provider" && p.moderation === "rejected");
  const about = draft ?? (row.stage === "rejected" ? rejected : null) ?? live ?? row.profiles[0] ?? null;
  const service = about ? (lang === "ar" ? about.name_ar : about.name_en) : null;
  let link: string | null = null;
  if (row.stage === "live_quiet" && live) link = `${origin}/${lang}/u/${live.id}`;
  else if (about && (row.stage === "draft" || row.stage === "rejected")) link = `${origin}/${lang}/categories/${about.slug}/onboarding?role=provider`;
  return { service, link };
}

function useTemplate(row: Row, admins: Admin[], me: string) {
  const adminName = admins.find((a) => a.id === me)?.name.split(/\s+/)[0] ?? "ouiKnow";
  return () => {
    const { service, link } = messageContext(row, window.location.origin);
    return whatsappTemplate(row.stage, row.language, { name: row.name, admin: adminName, service, link });
  };
}

async function logContact(id: string, kind: "whatsapp" | "call", detail?: string): Promise<JourneyFollowup | null> {
  const res = await request(`/api/admin/journey/${id}/contact`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ kind, detail }),
  });
  const body = res?.ok ? await res.json() : null;
  return body?.followup ?? null;
}

/**
 * WhatsApp (with the ready message for their step) and call. Opening either
 * logs the contact and moves someone not yet contacted to "contacted".
 */
export function ContactButtons({
  row,
  admins,
  me,
  compact,
  text,
  onUpdate,
}: {
  row: Row;
  admins: Admin[];
  me: string;
  compact?: boolean;
  text?: string;
  onUpdate: (change: Partial<Row>) => void;
}) {
  const t = useTranslations("Journey");
  const template = useTemplate(row, admins, me);
  const wa = whatsappNumber(row.phone);
  if (!row.phone) return compact ? null : <p className="text-xs text-muted">{t("noPhone")}</p>;

  async function after(kind: "whatsapp" | "call", detail?: string) {
    const followup = await logContact(row.id, kind, detail);
    if (followup) onUpdate({ followup });
  }

  const size = compact ? " px-3! py-1.5! text-xs" : "";
  return (
    <div className={`flex gap-2 ${compact ? "shrink-0" : "flex-wrap"}`}>
      {wa && (
        <a
          className={ui.buttonSecondary + size}
          href={`https://wa.me/${wa}?text=${encodeURIComponent(text ?? template())}`}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => void after("whatsapp", text ?? template())}
        >
          WhatsApp
        </a>
      )}
      <a className={ui.buttonSecondary + size} href={`tel:${row.phone}`} onClick={() => void after("call")}>
        {t("call")}
      </a>
    </div>
  );
}

type Detail = {
  user: {
    full_name: string | null;
    email: string | null;
    phone: string | null;
    contact_phone: string | null;
    nationality: string | null;
    preferred_language: string | null;
    created_at: string;
    last_seen_at: string | null;
    last_seen_platform: string | null;
    signup_source: string | null;
    photo_url: string | null;
    phone_verified_at: string | null;
    email_verified_at: string | null;
  };
  profiles: {
    id: string;
    role: string;
    status: string;
    moderation_status: string | null;
    created_at: string;
    updated_at: string;
    headline: string | null;
    categories: { slug: string; name_en: string; name_ar: string } | null;
  }[];
  forms: { category_slug: string; role: string; filled: string[]; total: number; started_at: string; updated_at: string }[];
  messages: { count: number; first_at: string | null; last_at: string | null };
  orders: { id: string; number: number | null; status: string; category: string | null; created_at: string }[];
  points: { total: number; first_at: string | null };
  referral: { by: string | null; at: string } | null;
  referred: number;
  events: { id: string; kind: string; detail: string | null; created_at: string; admin: string | null }[];
  reminders: { kind: string; sent_at: string }[];
  devices: { platform: string; updated_at: string }[];
};

type TimelineItem = { at: string; text: string; tone?: "muted" | "admin" };

// "vehicleType" -> "vehicle type": readable enough for an admin.
const words = (key: string) => key.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/_/g, " ").toLowerCase();

export default function UserJourneyPanel({
  row,
  admins,
  me,
  onClose,
  onUpdate,
}: {
  row: Row;
  admins: Admin[];
  me: string;
  onClose: () => void;
  onUpdate: (change: Partial<Row>) => void;
}) {
  const t = useTranslations("Journey");
  const locale = useLocale();
  const template = useTemplate(row, admins, me);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [failed, setFailed] = useState(false);
  const [message, setMessage] = useState(() => template());
  const [status, setStatus] = useState(row.followup?.status ?? "to_contact");
  const [assigned, setAssigned] = useState(row.followup?.assigned_to ?? "");
  const [remindOn, setRemindOn] = useState(row.followup?.remind_on ?? "");
  const [note, setNote] = useState(row.followup?.note ?? "");
  const [saving, setSaving] = useState<"idle" | "saving" | "saved" | "failed">("idle");
  const [inApp, setInApp] = useState({ title: "", body: "" });
  const [inAppState, setInAppState] = useState<"idle" | "sending" | "sent" | "failed">("idle");
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());

  useEffect(() => {
    getJson<Detail>(`/api/admin/journey/${row.id}`).then((body) => (body ? setDetail(body) : setFailed(true)));
  }, [row.id]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const fmt = (iso: string) => new Date(iso).toLocaleString(locale === "ar" ? "ar-LB" : "en-GB", { dateStyle: "medium", timeStyle: "short" });
  const named = (c: { name_en: string; name_ar: string } | null) => (c ? (locale === "ar" ? c.name_ar : c.name_en) : "");

  async function save() {
    setSaving("saving");
    const res = await request(`/api/admin/journey/${row.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status, assigned_to: assigned || null, remind_on: remindOn || null, note: note.trim() || null }),
    });
    const body = res?.ok ? await res.json() : null;
    if (body?.followup) {
      onUpdate({ followup: body.followup });
      setSaving("saved");
      getJson<Detail>(`/api/admin/journey/${row.id}`).then((d) => d && setDetail(d));
    } else setSaving("failed");
  }

  async function sendInApp() {
    setInAppState("sending");
    const res = await request("/api/admin/journey/message", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ requestId, title: inApp.title, body: inApp.body, userIds: [row.id] }),
    });
    if (res?.ok) {
      setInAppState("sent");
      setInApp({ title: "", body: "" });
      setRequestId(crypto.randomUUID());
      getJson<Detail>(`/api/admin/journey/${row.id}`).then((d) => d && setDetail(d));
    } else setInAppState("failed");
  }

  const timeline: TimelineItem[] = [];
  if (detail) {
    const u = detail.user;
    timeline.push({ at: u.created_at, text: t("tl.signedUp", { source: u.signup_source ?? (detail.referral ? "referral" : t("direct")) }) });
    if (detail.referral) timeline.push({ at: detail.referral.at, text: t("tl.referredBy", { name: detail.referral.by ?? "—" }) });
    if (u.phone_verified_at) timeline.push({ at: u.phone_verified_at, text: t("tl.phoneVerified") });
    for (const p of detail.profiles) {
      const service = named(p.categories);
      timeline.push({ at: p.created_at, text: t(p.role === "provider" ? "tl.startedProvider" : "tl.startedSeeker", { service }) });
      if (p.status !== "draft") {
        const key = p.moderation_status === "approved" ? "tl.live" : p.moderation_status === "rejected" ? "tl.rejected" : "tl.submitted";
        timeline.push({ at: p.updated_at, text: t(key, { service }) });
      }
    }
    for (const f of detail.forms) {
      const service = named(detail.profiles.find((p) => p.categories?.slug === f.category_slug)?.categories ?? null) || f.category_slug;
      timeline.push({ at: f.started_at, text: t("tl.openedForm", { service }), tone: "muted" });
      timeline.push({
        at: f.updated_at,
        text: t("tl.formProgress", { service, filled: f.filled.length, total: f.total, fields: f.filled.map(words).join(", ") || "—" }),
        tone: "muted",
      });
    }
    if (detail.messages.first_at) timeline.push({ at: detail.messages.first_at, text: t("tl.firstMessage") });
    if (detail.messages.last_at && detail.messages.count > 1) timeline.push({ at: detail.messages.last_at, text: t("tl.lastMessage", { count: detail.messages.count }) });
    for (const o of detail.orders) timeline.push({ at: o.created_at, text: t("tl.order", { number: o.number ?? "—", status: o.status }) });
    for (const r of detail.reminders) timeline.push({ at: r.sent_at, text: t("tl.reminder", { kind: t(`reminderKind.${r.kind}`) }), tone: "admin" });
    for (const e of detail.events) {
      if (e.kind === "reminder") continue; // shown from journey_reminders above
      const statusText = e.kind === "status" && e.detail ? t(`status.${e.detail}`) : e.detail ?? "";
      timeline.push({ at: e.created_at, text: t(`tl.event.${e.kind}`, { admin: e.admin ?? "—", detail: statusText }), tone: "admin" });
    }
    if (u.last_seen_at) timeline.push({ at: u.last_seen_at, text: t("tl.lastSeen", { platform: u.last_seen_platform === "app" ? t("hasApp") : t("web") }), tone: "muted" });
    timeline.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  }

  const missing = missingItems(row);

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-ink/40" onClick={onClose}>
      <aside className="h-full w-full max-w-xl overflow-y-auto bg-background p-5 shadow-xl" onClick={(e) => e.stopPropagation()} aria-label={row.name ?? t("noName")}>
        <div className="flex items-start justify-between gap-3 mb-4">
          <div className="flex items-center gap-3 min-w-0">
            {row.photo_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={row.photo_url} alt="" className="h-12 w-12 rounded-full object-cover" />
            ) : (
              <div className="h-12 w-12 rounded-full bg-surface-sunken" />
            )}
            <div className="min-w-0">
              <h2 className="font-display text-xl font-semibold truncate">{row.name || t("noName")}</h2>
              <span className={ui.badge(stageTone(row.stage))}>{t(`stage.${row.stage}`)}</span>
            </div>
          </div>
          <button type="button" className={ui.buttonGhost} onClick={onClose}>
            {t("close")}
          </button>
        </div>

        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm mb-4">
          <dt className="text-muted">{t("phone")}</dt>
          <dd dir="ltr" className="text-end sm:text-start">{row.phone ?? "—"}</dd>
          <dt className="text-muted">{t("email")}</dt>
          <dd className="truncate">{row.email ?? "—"}</dd>
          <dt className="text-muted">{t("language")}</dt>
          <dd>{row.language ?? "—"}</dd>
          <dt className="text-muted">{t("source")}</dt>
          <dd>{row.source ?? t("direct")}</dd>
          <dt className="text-muted">{t("device")}</dt>
          <dd>{row.has_app ? t("hasApp") : t("webOnly")}</dd>
        </dl>

        <div className="grid grid-cols-3 gap-2 mb-4 text-center">
          {[
            [t("statSent"), row.sent],
            [t("statReceived"), row.received],
            [t("statOrders"), row.orders],
            [t("statViews"), `${row.views14} / ${row.views}`],
            [t("statViewed"), row.viewed],
            [t("statPoints"), detail?.points.total ?? "…"],
          ].map(([label, value]) => (
            <div key={String(label)} className={ui.card + " p-2"}>
              <p className="text-lg font-semibold tabular-nums">{value}</p>
              <p className="text-[11px] text-muted leading-tight">{label}</p>
            </div>
          ))}
        </div>

        {missing.length > 0 && (
          <p className="text-sm text-warning mb-4">{t("missing", { items: missing.map((m) => t(`missingItem.${m}`)).join(", ") })}</p>
        )}

        <section className={ui.card + " p-4 mb-4 flex flex-col gap-3"}>
          <h3 className="font-semibold">{t("contactTitle")}</h3>
          {row.phone && <textarea className={ui.input} rows={5} value={message} onChange={(e) => setMessage(e.target.value)} dir="auto" />}
          <ContactButtons row={row} admins={admins} me={me} text={message} onUpdate={onUpdate} />
          <details>
            <summary className="text-sm cursor-pointer">{t("inAppTitle")}</summary>
            <div className="flex flex-col gap-2 mt-2">
              <input className={ui.input} maxLength={80} placeholder={t("messageTitle")} value={inApp.title} onChange={(e) => setInApp({ ...inApp, title: e.target.value })} />
              <textarea className={ui.input} rows={3} maxLength={2000} placeholder={t("messageBody")} value={inApp.body} onChange={(e) => setInApp({ ...inApp, body: e.target.value })} />
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  className={ui.buttonSecondary + " px-4! py-1.5!"}
                  disabled={inAppState === "sending" || inApp.title.trim().length < 2 || inApp.body.trim().length < 2}
                  onClick={sendInApp}
                >
                  {inAppState === "sending" ? t("sending") : t("send")}
                </button>
                {inAppState === "sent" && <span className="text-xs text-success">{t("messageSent", { count: 1 })}</span>}
                {inAppState === "failed" && <span className="text-xs text-danger">{t("messageFailed")}</span>}
              </div>
            </div>
          </details>
        </section>

        <section className={ui.card + " p-4 mb-4 flex flex-col gap-3"}>
          <h3 className="font-semibold">{t("followupTitle")}</h3>
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-xs text-muted">
              {t("statusLabel")}
              <select className={ui.select} value={status} onChange={(e) => setStatus(e.target.value as typeof status)}>
                {FOLLOWUP_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {t(`status.${s}`)}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs text-muted">
              {t("assignedLabel")}
              <select className={ui.select} value={assigned} onChange={(e) => setAssigned(e.target.value)}>
                <option value="">{t("nobody")}</option>
                {admins.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                    {a.id === me ? ` (${t("you")})` : ""}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs text-muted col-span-2">
              {t("remindLabel")}
              <input type="date" className={ui.input} value={remindOn} onChange={(e) => setRemindOn(e.target.value)} />
            </label>
          </div>
          <textarea className={ui.input} rows={3} maxLength={2000} placeholder={t("notePlaceholder")} value={note} onChange={(e) => setNote(e.target.value)} dir="auto" />
          <div className="flex items-center gap-2">
            <button type="button" className={ui.buttonPrimary} disabled={saving === "saving"} onClick={save}>
              {saving === "saving" ? t("saving") : t("save")}
            </button>
            {saving === "saved" && <span className="text-xs text-success">{t("saved")}</span>}
            {saving === "failed" && <span className="text-xs text-danger">{t("saveFailed")}</span>}
          </div>
        </section>

        <section>
          <h3 className="font-semibold mb-2">{t("timelineTitle")}</h3>
          {failed && <p className="text-sm text-danger">{t("loadFailed")}</p>}
          {!detail && !failed && <p className="text-sm text-muted">{t("loading")}</p>}
          <ol className="flex flex-col gap-2 border-s border-border ps-4">
            {timeline.map((item, i) => (
              <li key={i} className="text-sm">
                <p className={item.tone === "muted" ? "text-muted" : item.tone === "admin" ? "text-secondary" : ""}>{item.text}</p>
                <p className="text-[11px] text-muted">{fmt(item.at)}</p>
              </li>
            ))}
          </ol>
        </section>
      </aside>
    </div>
  );
}
