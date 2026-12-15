"use client";

import { useEffect, useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { ui } from "@/lib/ui";
import AdminPageHeader from "@/components/admin/admin-page-header";
import { getJson, request } from "@/lib/request";
import {
  customerReach,
  daysSince,
  funnels,
  inList,
  LISTS,
  missingItems,
  providerReach,
  tourSummary,
  type JourneyRow,
  type ListKey,
  type Stage,
} from "@/lib/journey";
import { MESSAGE_PRESETS } from "@/lib/journey-templates";
import type { VisitorSummary } from "@/app/api/admin/journey/route";
import UserJourneyPanel, { ContactButtons, stageTone } from "./user-panel";

export type Row = JourneyRow & { stage: Stage };
export type Admin = { id: string; name: string };

type Data = { me: string; users: Row[]; admins: Admin[]; settings: { reminders_enabled: boolean; weekly_email: boolean }; visitors?: VisitorSummary };

// A funnel bar picked: the people who reached that step and went no further.
type StepFilter = { track: "provider" | "customer"; index: number } | null;

const PAGE = 60;
// The most people one message goes to (see /api/admin/journey/message).
const MESSAGE_CAP = 5000;
const isProvider = (r: Row) => r.profiles.some((p) => p.role === "provider" && p.status !== "draft");

export default function AdminJourneyPage() {
  const t = useTranslations("Journey");
  const locale = useLocale();
  const [data, setData] = useState<Data | null>(null);
  const [failed, setFailed] = useState(false);
  const [list, setList] = useState<ListKey>("all");
  const [step, setStep] = useState<StepFilter>(null);
  const [q, setQ] = useState("");
  const [service, setService] = useState("");
  const [language, setLanguage] = useState("");
  const [device, setDevice] = useState("");
  // Who: customers (no provider profile) or providers; where; and whether they agreed to offers.
  const [kind, setKind] = useState<"" | "customers" | "providers">("");
  const [area, setArea] = useState("");
  const [offersOnly, setOffersOnly] = useState(false);
  const [sort, setSort] = useState<"newest" | "oldest" | "seen" | "unseen">("newest");
  const [shown, setShown] = useState(PAGE);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [openId, setOpenId] = useState<string | null>(null);
  const [composing, setComposing] = useState(false);
  // "Now" for day counts: fixed when the data arrives, so lists don't shift while open.
  const [now, setNow] = useState(0);

  useEffect(() => {
    getJson<Data>("/api/admin/journey").then((body) => {
      if (!body) return setFailed(true);
      setNow(Date.now());
      setData(body);
    });
  }, []);

  const rows = useMemo(() => data?.users ?? [], [data]);
  const me = data?.me ?? "";

  const services = useMemo(() => {
    const names = new Map<string, string>();
    for (const r of rows) for (const p of r.profiles) names.set(p.slug, locale === "ar" ? p.name_ar : p.name_en);
    return [...names.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [rows, locale]);

  const funnel = useMemo(() => funnels(rows, now), [rows, now]);
  const tour = useMemo(() => tourSummary(rows), [rows]);
  // Which side people picked: a provider profile, a customer request, both, or neither yet.
  const sides = useMemo(() => {
    const out = { provider: 0, customer: 0, both: 0, none: 0 };
    for (const r of rows) {
      const p = r.profiles.some((x) => x.role === "provider");
      const c = r.profiles.some((x) => x.role === "seeker");
      out[p && c ? "both" : p ? "provider" : c ? "customer" : "none"] += 1;
    }
    return out;
  }, [rows]);
  // Sign-ups by where they came from (first visit's source), over the same window as Visitors.
  const signupSources = useMemo(() => {
    const since = now - (data?.visitors?.days ?? 30) * 86_400_000;
    const counts = new Map<string, number>();
    for (const r of rows) if (Date.parse(r.created_at) >= since) counts.set(r.source ?? "direct", (counts.get(r.source ?? "direct") ?? 0) + 1);
    return [...counts].sort((a, b) => b[1] - a[1]);
  }, [rows, now, data?.visitors?.days]);
  // "What brings you here?": answers on that screen, and who signed up but stopped before it.
  const intents = useMemo(() => {
    const out = { need: 0, offer: 0, stoppedSetup: 0, stoppedQuestion: 0 };
    for (const r of rows) {
      if (r.intent_at && r.intent) out[r.intent] += 1;
      else if (!r.intent && r.profiles.length === 0) {
        if (!r.area_id || !r.name?.trim()) out.stoppedSetup += 1;
        else out.stoppedQuestion += 1;
      }
    }
    return out;
  }, [rows]);
  // Customers and providers in each area (a district), most people first.
  const areas = useMemo(() => {
    const byArea = new Map<string, { name: string; customers: number; providers: number; offers: number }>();
    for (const r of rows) {
      const key = r.area_id ?? "";
      const name = key ? ((locale === "ar" ? r.area_ar : r.area_en) ?? "?") : t("noArea");
      const row = byArea.get(key) ?? { name, customers: 0, providers: 0, offers: 0 };
      if (isProvider(r)) row.providers += 1;
      else row.customers += 1;
      if (r.offers) row.offers += 1;
      byArea.set(key, row);
    }
    return [...byArea].sort((a, b) => b[1].customers + b[1].providers - (a[1].customers + a[1].providers));
  }, [rows, locale, t]);
  const listCounts = useMemo(() => new Map(LISTS.map((l) => [l, rows.filter((r) => inList(r, l, me, now)).length])), [rows, me, now]);

  const visible = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const digits = needle.replace(/\D/g, "");
    const out = rows.filter((r) => {
      if (!inList(r, list, me, now)) return false;
      if (step) {
        const reach = step.track === "provider" ? providerReach(r, now) : customerReach(r, now);
        if (reach !== step.index + 1) return false;
      }
      if (service && !r.profiles.some((p) => p.slug === service)) return false;
      if (language && (r.language ?? "en") !== language) return false;
      if (device === "app" && !r.has_app) return false;
      if (device === "web" && r.has_app) return false;
      if (kind === "customers" && isProvider(r)) return false;
      if (kind === "providers" && !isProvider(r)) return false;
      if (area && (r.area_id ?? "none") !== area) return false;
      if (offersOnly && !r.offers) return false;
      if (needle) {
        const hay = `${r.name ?? ""} ${r.email ?? ""}`.toLowerCase();
        const phone = (r.phone ?? "").replace(/\D/g, "");
        if (!hay.includes(needle) && !(digits.length >= 3 && phone.includes(digits))) return false;
      }
      return true;
    });
    const seen = (r: Row) => (r.last_seen_at ? Date.parse(r.last_seen_at) : 0);
    out.sort((a, b) => {
      if (sort === "oldest") return Date.parse(a.created_at) - Date.parse(b.created_at);
      if (sort === "seen") return seen(b) - seen(a);
      if (sort === "unseen") return seen(a) - seen(b);
      return Date.parse(b.created_at) - Date.parse(a.created_at);
    });
    return out;
  }, [rows, list, step, service, language, device, kind, area, offersOnly, q, sort, me, now]);

  function pickList(next: ListKey) {
    setList(next);
    setStep(null);
    setShown(PAGE);
    setSelected(new Set());
  }

  function pickStep(next: StepFilter) {
    setStep(next);
    setList("all");
    setShown(PAGE);
    setSelected(new Set());
  }

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function updateRow(id: string, change: Partial<Row>) {
    setData((prev) => (prev ? { ...prev, users: prev.users.map((u) => (u.id === id ? { ...u, ...change } : u)) } : prev));
  }

  async function saveSetting(change: Partial<Data["settings"]>) {
    const res = await request("/api/admin/journey/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(change),
    });
    const body = res?.ok ? await res.json() : null;
    if (body?.settings) setData((prev) => (prev ? { ...prev, settings: body.settings } : prev));
  }

  function exportCsv() {
    const chosen = selected.size ? visible.filter((r) => selected.has(r.id)) : visible;
    const head = ["name", "phone", "email", "area", "type", "offers_ok", "language", "stage", "services", "signed_up", "last_seen", "app", "source", "follow_up", "assigned_to", "note"];
    const adminName = new Map((data?.admins ?? []).map((a) => [a.id, a.name]));
    const cell = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const lines = chosen.map((r) =>
      [
        r.name,
        // A plain number WhatsApp and Excel both read (+961...).
        r.phone ? `+${r.phone.replace(/\D/g, "")}` : "",
        r.email,
        (locale === "ar" ? r.area_ar : r.area_en) ?? "",
        isProvider(r) ? "provider" : "customer",
        r.offers ? "yes" : "no",
        r.language,
        t(`stage.${r.stage}`),
        r.profiles.map((p) => `${p.name_en} (${p.role})`).join("; "),
        r.created_at.slice(0, 10),
        r.last_seen_at?.slice(0, 10),
        r.has_app ? "yes" : "no",
        r.source,
        r.followup ? t(`status.${r.followup.status}`) : "",
        r.followup?.assigned_to ? adminName.get(r.followup.assigned_to) : "",
        r.followup?.note,
      ]
        .map(cell)
        .join(","),
    );
    // A byte-order mark so Excel reads the Arabic names correctly.
    const blob = new Blob(["﻿" + [head.join(","), ...lines].join("\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `ouiknow-users-${list}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  const settings = data?.settings;
  const open = openId ? rows.find((r) => r.id === openId) ?? null : null;
  const chosenIds = selected.size ? [...selected] : visible.map((r) => r.id);

  return (
    <>
      <AdminPageHeader
        title={t("title")}
        description={t("description")}
        actions={
          settings && (
            <div className="flex flex-col gap-2 text-sm">
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={settings.reminders_enabled} onChange={(e) => saveSetting({ reminders_enabled: e.target.checked })} />
                {t("autoReminders")}
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={settings.weekly_email} onChange={(e) => saveSetting({ weekly_email: e.target.checked })} />
                {t("weeklyEmail")}
              </label>
            </div>
          )
        }
      />

      {failed && <p className="text-sm text-danger">{t("loadFailed")}</p>}
      {!data && !failed && <p className="text-sm text-muted">{t("loading")}</p>}

      {data && (
        <>
          <section className={ui.card + " p-5 mb-4"}>
            <h2 className="font-semibold mb-1">{t("sidesTitle")}</h2>
            <p className="text-xs text-muted mb-3">{t("sidesHint")}</p>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-center">
              {(
                [
                  [t("sidesAll"), rows.length],
                  [t("sidesProvider"), sides.provider],
                  [t("sidesCustomer"), sides.customer],
                  [t("sidesBoth"), sides.both],
                  [t("sidesNone"), sides.none],
                ] as const
              ).map(([label, value]) => (
                <div key={label} className="rounded-xl bg-surface-sunken p-3">
                  <p className="text-xl font-semibold tabular-nums">{value}</p>
                  <p className="text-xs text-muted">{label}</p>
                </div>
              ))}
            </div>
          </section>

          <section className={ui.card + " p-5 mb-4"}>
            <h2 className="font-semibold mb-1">{t("intentTitle")}</h2>
            <p className="text-xs text-muted mb-3">{t("intentHint")}</p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
              {(
                [
                  [t("intentNeed"), intents.need],
                  [t("intentOffer"), intents.offer],
                  [t("intentStoppedSetup"), intents.stoppedSetup],
                  [t("intentStoppedQuestion"), intents.stoppedQuestion],
                ] as const
              ).map(([label, value]) => (
                <div key={label} className="rounded-xl bg-surface-sunken p-3">
                  <p className="text-xl font-semibold tabular-nums">{value}</p>
                  <p className="text-xs text-muted">{label}</p>
                </div>
              ))}
            </div>
          </section>

          <section className={ui.card + " p-5 mb-4"}>
            <h2 className="font-semibold mb-1">{t("areasTitle")}</h2>
            <p className="text-xs text-muted mb-3">{t("areasHint")}</p>
            <div className="max-h-80 overflow-y-auto">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-surface">
                  <tr className="text-xs text-muted">
                    <th className="text-start font-medium py-1">{t("area")}</th>
                    <th className="text-end font-medium py-1">{t("customers")}</th>
                    <th className="text-end font-medium py-1">{t("providers")}</th>
                    <th className="text-end font-medium py-1">{t("offersOk")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {areas.map(([id, a]) => (
                    <tr key={id || "none"} className={`cursor-pointer hover:bg-surface-sunken ${area === (id || "none") ? "bg-surface-sunken font-semibold" : ""}`} onClick={() => setArea(area === (id || "none") ? "" : id || "none")}>
                      <td className="py-1.5">{a.name}</td>
                      <td className="py-1.5 text-end tabular-nums">{a.customers}</td>
                      <td className="py-1.5 text-end tabular-nums">{a.providers}</td>
                      <td className="py-1.5 text-end tabular-nums">{a.offers}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {data.visitors && (
            <section className={ui.card + " p-5 mb-4"}>
              <h2 className="font-semibold mb-1">{t("visitorsTitle", { days: data.visitors.days })}</h2>
              <p className="text-xs text-muted mb-3">{t("visitorsHint")}</p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                {(
                  [
                    [t("visitorsOpened"), data.visitors.opened],
                    [t("visitorsNoAccount"), data.visitors.opened - data.visitors.signedIn],
                    [t("visitorsSignedIn"), data.visitors.signedIn],
                    [t("visitorsAppWeb"), `${data.visitors.app} / ${data.visitors.web}`],
                  ] as const
                ).map(([label, value]) => (
                  <div key={label} className="rounded-xl bg-surface-sunken p-3">
                    <p className="text-xl font-semibold tabular-nums">{value}</p>
                    <p className="text-xs text-muted">{label}</p>
                  </div>
                ))}
              </div>
              {data.visitors.bySource.length > 0 && (
                <table className="mt-4 w-full text-sm">
                  <thead>
                    <tr className="text-xs text-muted">
                      <th className="text-start font-medium py-1">{t("source")}</th>
                      <th className="text-end font-medium py-1">{t("visitorsOpened")}</th>
                      <th className="text-end font-medium py-1">{t("visitorsSignedIn")}</th>
                      <th className="text-end font-medium py-1">{t("signups")}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {[...new Set([...data.visitors.bySource.map((x) => x.source), ...signupSources.map(([s]) => s)])].map((source) => {
                      const v = data.visitors!.bySource.find((x) => x.source === source);
                      return (
                        <tr key={source}>
                          <td className="py-1.5">{source}</td>
                          <td className="py-1.5 text-end tabular-nums">{v?.opened ?? 0}</td>
                          <td className="py-1.5 text-end tabular-nums">{v?.signedIn ?? 0}</td>
                          <td className="py-1.5 text-end tabular-nums">{signupSources.find(([s]) => s === source)?.[1] ?? 0}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </section>
          )}

          <div className="grid gap-4 lg:grid-cols-2 mb-6">
            {(["provider", "customer"] as const).map((track) => (
              <section key={track} className={ui.card + " p-5"}>
                <h2 className="font-semibold mb-1">{t(`track.${track}`)}</h2>
                <p className="text-xs text-muted mb-4">{t("funnelHint")}</p>
                <ol className="flex flex-col gap-2">
                  {funnel[track].map((s, i, all) => {
                    const total = all[0].count || 1;
                    const next = all[i + 1]?.count;
                    const stopped = next === undefined ? null : s.count - next;
                    const active = step?.track === track && step.index === i;
                    return (
                      <li key={s.key}>
                        <button
                          type="button"
                          onClick={() => pickStep(active ? null : { track, index: i })}
                          className={`w-full text-start rounded-lg px-2 py-1.5 transition ${active ? "bg-surface-sunken ring-1 ring-ink" : "hover:bg-surface-sunken"}`}
                        >
                          <div className="flex items-baseline justify-between gap-3 text-sm">
                            <span>{t(`step.${s.key}`)}</span>
                            <span className="tabular-nums">
                              <strong>{s.count}</strong> <span className="text-muted text-xs">{Math.round((s.count / total) * 100)}%</span>
                            </span>
                          </div>
                          <div className="mt-1 h-2 rounded-full bg-surface-sunken overflow-hidden">
                            <div className="h-full rounded-full bg-primary" style={{ width: `${(s.count / total) * 100}%` }} />
                          </div>
                          {stopped !== null && stopped > 0 && <p className="mt-1 text-xs text-muted">{t("stoppedHere", { count: stopped })}</p>}
                        </button>
                      </li>
                    );
                  })}
                </ol>
              </section>
            ))}
          </div>

          {tour.started > 0 && (
            <section className={ui.card + " p-5 mb-6"}>
              <h2 className="font-semibold mb-1">{t("tourTitle")}</h2>
              <p className="text-xs text-muted mb-3">{t("tourHint")}</p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                {[
                  [t("tourStarted"), tour.started],
                  [t("tourCompleted"), tour.completed],
                  [t("tourInProgress"), tour.inProgress],
                  [t("tourSkipped"), tour.skipped],
                ].map(([label, value]) => (
                  <div key={String(label)} className="rounded-xl bg-surface-sunken p-3">
                    <p className="text-xl font-semibold tabular-nums">{value}</p>
                    <p className="text-xs text-muted">{label}</p>
                  </div>
                ))}
              </div>
              {tour.skipped > 0 && (
                <p className="text-xs text-muted mt-3">
                  {t("tourSkippedAt")} {tour.skippedAt.map((n, i) => t("tourStepCount", { step: i + 1, count: n })).join(" · ")}
                </p>
              )}
            </section>
          )}

          <div className="flex flex-wrap gap-2 mb-4">
            <button type="button" className={ui.pill(list === "all" && !step)} onClick={() => pickList("all")}>
              {t("list.all")} <span className="text-muted">{rows.length}</span>
            </button>
            {LISTS.map((l) => (
              <button key={l} type="button" className={ui.pill(list === l)} onClick={() => pickList(l)}>
                {t(`list.${l}`)} <span className="text-muted">{listCounts.get(l)}</span>
              </button>
            ))}
          </div>
          {list !== "all" && <p className="text-xs text-muted mb-4">{t(`listHint.${list}`)}</p>}
          {step && (
            <p className="text-xs text-muted mb-4">
              {t("stepFilter", { step: t(`step.${funnel[step.track][step.index].key}`) })}{" "}
              <button type="button" className={ui.link} onClick={() => pickStep(null)}>
                {t("clear")}
              </button>
            </p>
          )}

          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5 mb-4">
            <input className={ui.input + " lg:col-span-2"} placeholder={t("search")} value={q} onChange={(e) => setQ(e.target.value)} />
            <select className={ui.select} value={service} onChange={(e) => setService(e.target.value)} aria-label={t("service")}>
              <option value="">{t("allServices")}</option>
              {services.map(([slug, name]) => (
                <option key={slug} value={slug}>
                  {name}
                </option>
              ))}
            </select>
            <div className="grid grid-cols-2 gap-2">
              <select className={ui.select} value={language} onChange={(e) => setLanguage(e.target.value)} aria-label={t("language")}>
                <option value="">{t("anyLanguage")}</option>
                <option value="en">English</option>
                <option value="ar">العربية</option>
                <option value="fr">Français</option>
              </select>
              <select className={ui.select} value={device} onChange={(e) => setDevice(e.target.value)} aria-label={t("device")}>
                <option value="">{t("anyDevice")}</option>
                <option value="app">{t("hasApp")}</option>
                <option value="web">{t("webOnly")}</option>
              </select>
            </div>
            <select className={ui.select} value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} aria-label={t("sort")}>
              <option value="newest">{t("sortNewest")}</option>
              <option value="oldest">{t("sortOldest")}</option>
              <option value="seen">{t("sortSeen")}</option>
              <option value="unseen">{t("sortUnseen")}</option>
            </select>
          </div>

          <div className="grid gap-2 sm:grid-cols-3 mb-4">
            <select className={ui.select} value={kind} onChange={(e) => setKind(e.target.value as typeof kind)} aria-label={t("kind")}>
              <option value="">{t("kindAll")}</option>
              <option value="customers">{t("kindCustomers")}</option>
              <option value="providers">{t("kindProviders")}</option>
            </select>
            <select className={ui.select} value={area} onChange={(e) => setArea(e.target.value)} aria-label={t("area")}>
              <option value="">{t("anyArea")}</option>
              {areas.map(([id, a]) => (
                <option key={id || "none"} value={id || "none"}>
                  {a.name}
                </option>
              ))}
            </select>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={offersOnly} onChange={(e) => setOffersOnly(e.target.checked)} className="h-4 w-4 accent-primary" />
              {t("offersOnly")}
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-2 mb-4 text-sm">
            <span className="text-muted">
              {selected.size ? t("selectedCount", { count: selected.size }) : t("showingCount", { count: visible.length })}
            </span>
            <button
              type="button"
              className={ui.buttonGhost}
              onClick={() => setSelected(selected.size ? new Set() : new Set(visible.map((r) => r.id)))}
            >
              {selected.size ? t("selectNone") : t("selectAll")}
            </button>
            <button type="button" className={ui.buttonSecondary + " px-4! py-1.5!"} disabled={!visible.length} onClick={() => setComposing(true)}>
              {t("messageThese", { count: Math.min(chosenIds.length, MESSAGE_CAP) })}
            </button>
            <button type="button" className={ui.buttonSecondary + " px-4! py-1.5!"} disabled={!visible.length} onClick={exportCsv}>
              {t("export")}
            </button>
          </div>

          {visible.length === 0 && <p className="text-sm text-muted">{t("empty")}</p>}

          <div className="flex flex-col gap-2">
            {visible.slice(0, shown).map((r) => (
              <UserRow
                key={r.id}
                row={r}
                admins={data.admins}
                me={me}
                now={now}
                checked={selected.has(r.id)}
                onCheck={() => toggle(r.id)}
                onOpen={() => setOpenId(r.id)}
                onUpdate={(change) => updateRow(r.id, change)}
              />
            ))}
          </div>
          {visible.length > shown && (
            <button type="button" className={ui.buttonSecondary + " mt-4"} onClick={() => setShown((n) => n + PAGE)}>
              {t("showMore", { count: visible.length - shown })}
            </button>
          )}

          {open && (
            <UserJourneyPanel row={open} admins={data.admins} me={me} onClose={() => setOpenId(null)} onUpdate={(change) => updateRow(open.id, change)} />
          )}
          {composing && <Composer userIds={chosenIds.slice(0, MESSAGE_CAP)} onClose={() => setComposing(false)} />}
        </>
      )}
    </>
  );
}

function tourLabel(t: ReturnType<typeof useTranslations>, tour: NonNullable<Row["tour"]>) {
  if (tour.last === "tutorial_completed") return t("tourDone");
  if (tour.last === "tutorial_skipped") return t("tourSkippedStep", { step: tour.step ?? "?" });
  if (tour.last === "tutorial_step_completed") return t("tourAtStep", { step: Number(tour.step ?? 0) + 1 });
  return t("tourAtStep", { step: 1 });
}

function relative(t: ReturnType<typeof useTranslations>, iso: string | null, now: number) {
  const d = daysSince(iso, now);
  if (d === null) return t("never");
  if (d === 0) return t("today");
  return t("daysAgo", { count: d });
}

function UserRow({
  row,
  admins,
  me,
  now,
  checked,
  onCheck,
  onOpen,
  onUpdate,
}: {
  row: Row;
  admins: Admin[];
  me: string;
  now: number;
  checked: boolean;
  onCheck: () => void;
  onOpen: () => void;
  onUpdate: (change: Partial<Row>) => void;
}) {
  const t = useTranslations("Journey");
  const locale = useLocale();
  const missing = missingItems(row);
  const assignee = row.followup?.assigned_to ? admins.find((a) => a.id === row.followup!.assigned_to)?.name : null;

  return (
    <div className={ui.card + " p-4 flex gap-3 items-start"}>
      <input type="checkbox" className="mt-1.5" checked={checked} onChange={onCheck} aria-label={t("select")} />
      <button type="button" onClick={onOpen} className="flex-1 min-w-0 text-start">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium truncate">{row.name || row.email || row.phone || t("noName")}</span>
          <span className={ui.badge(stageTone(row.stage))}>{t(`stage.${row.stage}`)}</span>
          {row.followup && <span className={ui.badge("secondary")}>{t(`status.${row.followup.status}`)}</span>}
          {assignee && <span className="text-xs text-muted">→ {assignee}</span>}
          {row.tour && <span className="text-xs text-muted">· {tourLabel(t, row.tour)}</span>}
        </div>
        <p className="text-xs text-muted mt-1">
          {[
            row.phone,
            row.profiles.map((p) => `${locale === "ar" ? p.name_ar : p.name_en}${p.role === "seeker" ? ` (${t("seeking")})` : ""}`).join(", ") || null,
            t("signedUpAgo", { when: relative(t, row.created_at, now) }),
            row.last_seen_at ? t("seenAgo", { when: relative(t, row.last_seen_at, now) }) : null,
            row.has_app ? t("hasApp") : t("webOnly"),
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
        {missing.length > 0 && <p className="text-xs text-warning mt-1">{t("missing", { items: missing.map((m) => t(`missingItem.${m}`)).join(", ") })}</p>}
        {row.followup?.note && <p className="text-xs mt-1 line-clamp-1">📝 {row.followup.note}</p>}
      </button>
      <ContactButtons row={row} admins={admins} me={me} compact onUpdate={onUpdate} />
    </div>
  );
}

function Composer({ userIds, onClose }: { userIds: string[]; onClose: () => void }) {
  const t = useTranslations("Journey");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [requestId] = useState(() => crypto.randomUUID());
  const [state, setState] = useState<"idle" | "sending" | "sent" | "failed">("idle");
  const [count, setCount] = useState(0);

  async function send() {
    setState("sending");
    const res = await request("/api/admin/journey/message", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ requestId, title, body, userIds }),
    });
    const json = res?.ok ? await res.json() : null;
    if (json) {
      setCount(json.recipients ?? 0);
      setState("sent");
    } else setState("failed");
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-ink/40 p-4" onClick={onClose}>
      <div className={ui.card + " w-full max-w-lg p-5 flex flex-col gap-3"} onClick={(e) => e.stopPropagation()}>
        <h2 className="font-semibold">{t("composeTitle", { count: userIds.length })}</h2>
        <p className="text-xs text-muted">{t("composeHint")}</p>
        <div className="flex flex-wrap gap-2">
          {MESSAGE_PRESETS.map((p) => (
            <button
              key={p.key}
              type="button"
              className={ui.pill(false)}
              onClick={() => {
                setTitle(p.title);
                setBody(p.body);
              }}
            >
              {t(`preset.${p.key}`)}
            </button>
          ))}
        </div>
        <input className={ui.input} maxLength={80} placeholder={t("messageTitle")} value={title} onChange={(e) => setTitle(e.target.value)} />
        <textarea className={ui.input} rows={6} maxLength={2000} placeholder={t("messageBody")} value={body} onChange={(e) => setBody(e.target.value)} />
        {state === "sent" && <p className="text-sm text-success">{t("messageSent", { count })}</p>}
        {state === "failed" && <p className="text-sm text-danger">{t("messageFailed")}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className={ui.buttonGhost} onClick={onClose}>
            {state === "sent" ? t("close") : t("cancel")}
          </button>
          {state !== "sent" && (
            <button
              type="button"
              className={ui.buttonPrimary}
              disabled={state === "sending" || title.trim().length < 2 || body.trim().length < 2}
              onClick={send}
            >
              {state === "sending" ? t("sending") : t("send")}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
