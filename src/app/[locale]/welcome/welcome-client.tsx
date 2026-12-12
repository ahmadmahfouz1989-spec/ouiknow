"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { LOOK } from "@/components/category-look";
import { BriefcaseIcon, BuildingIcon, DotsIcon, PersonIcon, SearchIcon } from "@/components/home-icons";
import { ui } from "@/lib/ui";
import { track } from "@/lib/track";
import { readTour, startTour, writeTour } from "@/lib/tour";

type Service = { slug: string; icon: string; name: string };

// The four ways to use ouiKnow. One account can be all of them: each is a
// profile in a service, added any time (Profile → Add a role).
export const ACCOUNT_TYPES = ["customer", "individual", "company", "organization"] as const;
export type AccountType = (typeof ACCOUNT_TYPES)[number];

// Where a company or an organization can offer its services: categories
// that know businesses (cleaning teams, salons, garages, and the standard
// professional ones) -- an organization only in the professional ones.
const COMPANY_CATEGORIES = ["cleaning", "beauty", "car", "legal", "engineering", "medical", "finance", "digital", "translation", "media", "events", "education"];
const ORGANIZATION_CATEGORIES = ["legal", "engineering", "medical", "finance", "digital", "translation", "media", "events", "education"];

const LOOKS: Record<AccountType, { Icon: (p: { className?: string }) => React.ReactNode; circle: string; pill: string }> = {
  customer: { Icon: SearchIcon, circle: "bg-primary-soft text-primary", pill: "bg-primary-soft text-primary" },
  individual: { Icon: PersonIcon, circle: "bg-secondary-soft text-secondary", pill: "bg-secondary-soft text-secondary" },
  company: { Icon: BriefcaseIcon, circle: "bg-accent-soft text-accent-hover", pill: "bg-accent-soft text-accent-hover" },
  organization: { Icon: BuildingIcon, circle: "bg-sky-soft text-sky-ink", pill: "bg-sky-soft text-sky-ink" },
};

export default function WelcomeClient({ categories, title, adding = false }: { categories: Service[]; title: string; adding?: boolean }) {
  const t = useTranslations("Welcome");
  const [type, setType] = useState<AccountType | null>(null);

  function choose(a: AccountType) {
    setType(a);
    track("role_selected", { role: a === "customer" ? "seeker" : "provider", type: a });
    // Someone new who needs help gets the guided tour of a first Delivery request (once).
    if (a === "customer" && !adding) startTour({ replay: false });
    // Went back and chose to offer a service instead: the customer tour isn't for them.
    const tour = readTour();
    if (a !== "customer" && tour?.status === "active" && tour.step === 0 && !tour.replay) {
      track("tutorial_skipped", { step: 1 });
      writeTour({ ...tour, status: "skipped" });
    }
  }

  if (!type) {
    return (
      <>
        <h1 className="font-display text-2xl font-bold">{adding ? t("addTitle") : title}</h1>
        <p className="mt-1 mb-6 text-sm text-muted">{t("subtitle")}</p>
        <div className="flex flex-col gap-3">
          {ACCOUNT_TYPES.map((a) => {
            const look = LOOKS[a];
            return (
              <button key={a} type="button" onClick={() => choose(a)} className={ui.cardHover + " flex items-center gap-4 p-5 text-start"}>
                <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full ${look.circle}`}>
                  <look.Icon className="h-6 w-6" />
                </span>
                <span>
                  <span className="block font-display text-lg font-semibold">{t(`${a}Title`)}</span>
                  <span className="block text-sm text-muted">{t(`${a}Body`)}</span>
                  <span className={`mt-2 inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${look.pill}`}>{t(`${a}Role`)}</span>
                </span>
              </button>
            );
          })}
        </div>
        <p className="mt-4 text-xs text-muted">{t("manyRoles")}</p>
        {!adding && (
          <Link href="/feed" className={ui.link + " mt-4 inline-block text-sm"}>
            {t("skip")}
          </Link>
        )}
      </>
    );
  }

  const shown =
    type === "company" ? categories.filter((c) => COMPANY_CATEGORIES.includes(c.slug)) : type === "organization" ? categories.filter((c) => ORGANIZATION_CATEGORIES.includes(c.slug)) : categories;
  const href = (slug: string) => (type === "customer" ? `/categories/${slug}/onboarding?role=seeker` : `/categories/${slug}/onboarding?role=provider&as=${type}`);

  return (
    <>
      <button type="button" onClick={() => setType(null)} className={ui.link + " mb-3 text-sm"}>
        {t("back")}
      </button>
      <h1 className="font-display text-2xl font-bold">{type === "customer" ? t("whichNeed") : t("whichOffer")}</h1>
      <p className="mt-1 mb-6 text-sm text-muted">{type === "company" || type === "organization" ? t("whichBodyBusiness") : t("whichBody")}</p>
      {shown.length === 0 && <p className="text-sm text-muted">{t("noneYet")}</p>}
      <div className="grid grid-cols-2 gap-3">
        {shown.map((c) => {
          const look = LOOK[c.slug] ?? { Icon: DotsIcon, card: "bg-sky-soft/70", circle: "bg-sky-soft text-sky-ink" };
          return (
            <Link key={c.slug} href={href(c.slug)} data-tour={type === "customer" && c.slug === "errands" ? "delivery" : undefined} className={`flex flex-col gap-3 rounded-2xl p-4 transition active:scale-[0.98] ${look.card}`}>
              <span className={`flex h-11 w-11 items-center justify-center rounded-full ${look.circle}`}>
                <look.Icon className="h-6 w-6" />
              </span>
              <span className="font-display font-bold leading-tight text-ink">{c.name}</span>
            </Link>
          );
        })}
      </div>
    </>
  );
}
