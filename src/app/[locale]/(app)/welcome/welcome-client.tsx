"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Link, useRouter } from "@/i18n/navigation";
import { LOOK } from "@/components/category-look";
import { BriefcaseIcon, BuildingIcon, DotsIcon, PersonIcon, SearchIcon } from "@/components/home-icons";
import AreaSelect from "@/components/area-select";
import TwoLanguages from "@/components/two-languages";
import type { DistrictGroup } from "@/lib/region-places";
import { ui } from "@/lib/ui";
import { request } from "@/lib/request";
import { track } from "@/lib/track";
import { readTour, startTour, writeTour } from "@/lib/tour";

type Service = { slug: string; icon: string; nameEn: string; nameAr: string };

// The three ways to offer a service. One account can be several: each is a
// profile in a service, added any time (Profile → Create a provider profile).
export const PROVIDER_TYPES = ["individual", "company", "organization"] as const;
export type ProviderType = (typeof PROVIDER_TYPES)[number];

// Where a company or an organization can offer its services: categories
// that know businesses (cleaning teams, salons, garages, and the standard
// professional ones) -- an organization only in the professional ones.
const COMPANY_CATEGORIES = ["cleaning", "beauty", "car", "legal", "engineering", "medical", "finance", "digital", "translation", "media", "events", "education"];
const ORGANIZATION_CATEGORIES = ["legal", "engineering", "medical", "finance", "digital", "translation", "media", "events", "education"];

const LOOKS: Record<ProviderType, { Icon: (p: { className?: string }) => React.ReactNode; circle: string }> = {
  individual: { Icon: PersonIcon, circle: "bg-secondary-soft text-secondary" },
  company: { Icon: BriefcaseIcon, circle: "bg-accent-soft text-accent-hover" },
  organization: { Icon: BuildingIcon, circle: "bg-sky-soft text-sky-ink" },
};

// Always in both languages, whatever the app's language.
const ANSWERS = {
  need: { en: "I need a service", ar: "بدّي خدمة", exEn: "Plumber, delivery, tutor, cleaning...", exAr: "سبّاك، توصيل، أستاذ خصوصي، تنظيف..." },
  offer: { en: "I offer a service", ar: "بقدّم خدمة", exEn: "I have a skill or business and want clients near me", exAr: "عندي مهنة أو شغل وبدّي زبائن بمنطقتي" },
};

export type WelcomeStage = "setup" | "choose" | "offer";

async function save(change: { fullName?: string; areaId?: string; offers?: boolean; intent?: "need" | "offer"; language?: string }) {
  const res = await request("/api/account/setup", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(change) });
  return !!res?.ok;
}

export default function WelcomeClient({
  initialStage,
  afterSetup,
  categories,
  groups,
  initial,
  next,
  adding,
}: {
  initialStage: WelcomeStage;
  /** Where the sign-up step leads: the question, the provider types, or on (already answered). */
  afterSetup: "choose" | "offer" | "done";
  categories: Service[];
  groups: DistrictGroup[];
  initial: { fullName: string; areaId: string; offers: boolean };
  next: string | null;
  adding: boolean;
}) {
  const t = useTranslations("Welcome");
  const locale = useLocale();
  const router = useRouter();
  const [stage, setStage] = useState<WelcomeStage>(initialStage);
  const [type, setType] = useState<ProviderType | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function needService() {
    setBusy(true);
    setFailed(false);
    track("role_selected", { role: "seeker", type: "customer" });
    if (!(await save({ intent: "need" }))) {
      setBusy(false);
      setFailed(true);
      return;
    }
    // Someone new who needs help gets the guided tour of a first Delivery request (once).
    if (!adding) startTour({ replay: false });
    router.replace(next ?? "/feed");
    router.refresh();
  }

  async function offerService() {
    setFailed(false);
    track("role_selected", { role: "provider" });
    setStage("offer");
    // The customer tour isn't for someone offering a service.
    const tour = readTour();
    if (tour?.status === "active" && tour.step === 0 && !tour.replay) {
      track("tutorial_skipped", { step: 1 });
      writeTour({ ...tour, status: "skipped" });
    }
    await save({ intent: "offer" });
  }

  if (stage === "setup") {
    return (
      <SetupStep
        groups={groups}
        initial={initial}
        onDone={() => {
          if (afterSetup === "done") {
            router.replace(next ?? "/feed");
            router.refresh();
          } else setStage(afterSetup);
        }}
      />
    );
  }

  if (stage === "choose") {
    return (
      <>
        <h1 className="font-display text-2xl font-bold">{t("whatBrings")}</h1>
        <p className="mt-1 mb-6 text-sm text-muted">{t("whatBringsBody")}</p>
        <div className="flex flex-col gap-3">
          <button
            type="button"
            disabled={busy}
            onClick={needService}
            className="flex min-h-32 items-center gap-4 rounded-3xl bg-primary p-6 text-start text-on-primary shadow-sm transition hover:bg-primary-hover active:scale-[0.98] disabled:opacity-70"
          >
            <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-white/20">
              <SearchIcon className="h-7 w-7" />
            </span>
            <TwoLanguages
              locale={locale}
              en={ANSWERS.need.en}
              ar={ANSWERS.need.ar}
              mainClassName="font-display text-2xl font-bold"
              otherClassName="text-base font-semibold opacity-85"
            />
          </button>
          <TwoLanguages locale={locale} en={ANSWERS.need.exEn} ar={ANSWERS.need.exAr} className="-mt-1 mb-2 px-2" mainClassName="text-sm text-ink/80" otherClassName="text-xs text-muted" />

          <button type="button" disabled={busy} onClick={offerService} className={ui.cardHover + " flex items-center gap-4 p-5 text-start"}>
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-secondary-soft text-secondary">
              <BriefcaseIcon className="h-6 w-6" />
            </span>
            <TwoLanguages locale={locale} en={ANSWERS.offer.en} ar={ANSWERS.offer.ar} mainClassName="font-display text-lg font-semibold" otherClassName="text-sm text-muted" />
          </button>
          <TwoLanguages locale={locale} en={ANSWERS.offer.exEn} ar={ANSWERS.offer.exAr} className="-mt-1 px-2" mainClassName="text-sm text-ink/80" otherClassName="text-xs text-muted" />
        </div>
        {failed && <p className="mt-4 rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">{t("saveFailed")}</p>}
      </>
    );
  }

  // Offering a service: which kind of provider, then which service.
  if (!type) {
    return (
      <>
        <button type="button" disabled={busy} onClick={needService} className={ui.buttonSecondary + " mb-5 w-full"}>
          {t("backNeed")}
        </button>
        <h1 className="font-display text-2xl font-bold">{t("offerAs")}</h1>
        <p className="mt-1 mb-6 text-sm text-muted">{t("offerAsBody")}</p>
        <div className="flex flex-col gap-3">
          {PROVIDER_TYPES.map((a) => {
            const look = LOOKS[a];
            return (
              <button key={a} type="button" onClick={() => setType(a)} className={ui.cardHover + " flex items-center gap-4 p-5 text-start"}>
                <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full ${look.circle}`}>
                  <look.Icon className="h-6 w-6" />
                </span>
                <span>
                  <span className="block font-display text-lg font-semibold">{t(`${a}Title`)}</span>
                  <span className="block text-sm text-muted">{t(`${a}Body`)}</span>
                </span>
              </button>
            );
          })}
        </div>
        <p className="mt-4 text-xs text-muted">{t("areasLater")}</p>
        {failed && <p className="mt-4 rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">{t("saveFailed")}</p>}
      </>
    );
  }

  const shown = type === "company" ? categories.filter((c) => COMPANY_CATEGORIES.includes(c.slug)) : type === "organization" ? categories.filter((c) => ORGANIZATION_CATEGORIES.includes(c.slug)) : categories;
  return (
    <>
      <button type="button" onClick={() => setType(null)} className={ui.link + " mb-3 text-sm"}>
        {t("back")}
      </button>
      <h1 className="font-display text-2xl font-bold">{t("whichOffer")}</h1>
      <p className="mt-1 mb-6 text-sm text-muted">{type === "individual" ? t("whichBody") : t("whichBodyBusiness")}</p>
      {shown.length === 0 && <p className="text-sm text-muted">{t("noneYet")}</p>}
      <div className="grid grid-cols-2 gap-3">
        {shown.map((c) => {
          const look = LOOK[c.slug] ?? { Icon: DotsIcon, card: "bg-sky-soft/70", circle: "bg-sky-soft text-sky-ink" };
          return (
            <Link key={c.slug} href={`/categories/${c.slug}/onboarding?role=provider&as=${type}`} className={`flex flex-col gap-3 rounded-2xl p-4 transition active:scale-[0.98] ${look.card}`}>
              <span className={`flex h-11 w-11 items-center justify-center rounded-full ${look.circle}`}>
                <look.Icon className="h-6 w-6" />
              </span>
              <TwoLanguages locale={locale} en={c.nameEn} ar={c.nameAr} mainClassName="font-display font-bold leading-tight text-ink" otherClassName="mt-0.5 text-xs leading-tight text-ink/60" />
            </Link>
          );
        })}
      </div>
    </>
  );
}

/** The last of sign-up: name, area (from the list) and, if they like, offers and news. */
function SetupStep({ groups, initial, onDone }: { groups: DistrictGroup[]; initial: { fullName: string; areaId: string; offers: boolean }; onDone: () => void }) {
  const t = useTranslations("Welcome");
  const locale = useLocale();
  const [fullName, setFullName] = useState(initial.fullName);
  const [areaId, setAreaId] = useState(initial.areaId);
  const [offers, setOffers] = useState(initial.offers);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (fullName.trim().length < 2) return setError(t("nameRequired"));
    if (!areaId) return setError(t("areaRequired"));
    setBusy(true);
    setError(null);
    const ok = await save({ fullName: fullName.trim(), areaId, offers, language: locale });
    setBusy(false);
    if (!ok) return setError(t("saveFailed"));
    track("registration_completed", { offers });
    onDone();
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <div>
        <h1 className="font-display text-2xl font-bold">{t("setupTitle")}</h1>
        <p className="mt-1 text-sm text-muted">{t("setupBody")}</p>
      </div>
      <label className="flex flex-col gap-1.5">
        <span className={ui.label}>{t("nameLabel")}</span>
        <input className={ui.input} autoComplete="name" maxLength={80} value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder={t("namePlaceholder")} />
      </label>
      <label className="flex flex-col gap-1.5">
        <span className={ui.label}>{t("areaLabel")}</span>
        <AreaSelect groups={groups} value={areaId} onChange={setAreaId} placeholder={t("areaPlaceholder")} />
      </label>
      <label className="flex items-start gap-2 text-sm text-ink/85">
        <input type="checkbox" checked={offers} onChange={(e) => setOffers(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-primary" />
        <span>{t("offersConsent")}</span>
      </label>
      {error && <p className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">{error}</p>}
      <button type="submit" disabled={busy} className={ui.buttonPrimary + " w-full"}>
        {busy ? t("saving") : t("continue")}
      </button>
    </form>
  );
}
