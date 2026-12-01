import { cache } from "react";
import type { Metadata } from "next";
import Image from "next/image";
import { notFound } from "next/navigation";
import { getMessages, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import AppShell from "@/components/app-shell";
import BackButton from "@/components/back-button";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { loadBusinessPage, socialUrl } from "@/lib/businesses";
import { subcategoryLabel } from "@/lib/subcategory-label";
import { labelOr } from "@/lib/i18n-fallback";
import { canOptimize } from "@/lib/image-src";
import { BuildingIcon, GlobeIcon, PinIcon } from "@/components/home-icons";
import { ui } from "@/lib/ui";

const getBusiness = cache((id: string) => loadBusinessPage(createAdminClient(), id));

export async function generateMetadata({ params }: { params: Promise<{ locale: string; id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const b = await getBusiness(id);
  if (!b) return {};
  const description = (b.description ?? "").slice(0, 200) || undefined;
  return {
    title: `${b.name} · ouiKnow`,
    description,
    openGraph: { title: b.name, description, images: b.logoUrl ? [{ url: b.logoUrl, alt: b.name }] : undefined },
  };
}

/**
 * A company's or organization's page, open to everyone: logo, about,
 * where, links, every service it offers (each opens its profile, where
 * people message or call) and photos of its work.
 */
export default async function BusinessPage({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  const b = await getBusiness(id);
  if (!b) notFound();
  const t = await getTranslations("Business");
  const tTrades = await getTranslations("Trades");
  const messages = await getMessages();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const own = user?.id === b.ownerUserId;
  const ar = locale === "ar";
  const place = b.place ? (ar ? b.place.name_ar : b.place.name_en) : null;
  const label = (slug: string, code: string) =>
    slug === "maintenance" ? labelOr(tTrades as never, code) : subcategoryLabel(messages, code, slug);
  const links = [
    b.website && { href: b.website, text: b.website.replace(/^https?:\/\/(www\.)?/i, "").replace(/\/$/, "") },
    socialUrl("instagram", b.instagram) && { href: socialUrl("instagram", b.instagram)!, text: "Instagram" },
    socialUrl("facebook", b.facebook) && { href: socialUrl("facebook", b.facebook)!, text: "Facebook" },
  ].filter((l): l is { href: string; text: string } => !!l);

  return (
    <AppShell active="feed">
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-6">
        <BackButton />
        <section className={ui.card + " flex flex-col gap-4 p-5 sm:flex-row sm:items-center"}>
          <div className="flex size-24 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-surface-sunken text-muted">
            {b.logoUrl ? (
              <Image src={b.logoUrl} alt={b.name} width={96} height={96} unoptimized={!canOptimize(b.logoUrl)} className="size-full object-cover" />
            ) : (
              <BuildingIcon className="size-10" />
            )}
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <span className={ui.badge("secondary") + " self-start"}>{t(b.kind)}</span>
            <h1 className="font-display text-2xl font-bold text-ink" dir="auto">
              {b.name}
            </h1>
            {(place || b.address) && (
              <p className="flex items-center gap-1 text-sm text-muted">
                <PinIcon className="size-4 shrink-0" />
                <span dir="auto">{[b.address, place].filter(Boolean).join(", ")}</span>
              </p>
            )}
            {links.length > 0 && (
              <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                <GlobeIcon className="size-4 text-muted" />
                {links.map((l) => (
                  <a key={l.href} href={l.href} target="_blank" rel="noopener noreferrer nofollow" className="font-medium text-primary hover:underline">
                    {l.text}
                  </a>
                ))}
              </p>
            )}
          </div>
          {own && (
            <Link href={`/b/${b.id}/edit`} className={ui.buttonSecondary + " self-start"}>
              {t("edit")}
            </Link>
          )}
        </section>

        {b.description && (
          <section className="flex flex-col gap-2">
            <h2 className="font-display text-lg font-semibold">{t("about")}</h2>
            <p className="whitespace-pre-line text-ink" dir="auto">
              {b.description}
            </p>
          </section>
        )}

        <section className="flex flex-col gap-3">
          <h2 className="font-display text-lg font-semibold">{t("services")}</h2>
          {b.services.length === 0 && <p className="text-sm text-muted">{own ? t("noServicesOwn") : t("noServices")}</p>}
          <ul className="flex flex-col gap-3">
            {b.services.map((s) => (
              <li key={s.profileId}>
                <Link href={`/u/${s.profileId}`} className={ui.card + " flex flex-col gap-2 p-4 transition-colors hover:bg-surface-raised"}>
                  <span className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-ink">{ar ? s.category.name_ar : s.category.name_en}</span>
                    <span className="text-sm font-medium text-primary">{t("contact")}</span>
                  </span>
                  {s.codes.length > 0 && (
                    <span className="flex flex-wrap gap-1.5">
                      {s.codes.slice(0, 8).map((c) => (
                        <span key={c} className={ui.badge("secondary")}>
                          {label(s.category.slug, c)}
                        </span>
                      ))}
                    </span>
                  )}
                  {s.yearsExperience && <span className="text-xs text-muted">{t("years", { years: s.yearsExperience })}</span>}
                </Link>
              </li>
            ))}
          </ul>
          {own && (
            <Link href="/categories" className="self-start text-sm font-medium text-primary hover:underline">
              {t("addService")}
            </Link>
          )}
        </section>

        {b.photos.length > 0 && (
          <section className="flex flex-col gap-3">
            <h2 className="font-display text-lg font-semibold">{t("work")}</h2>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {b.photos.map((p) => (
                <Link key={p.url} href={`/u/${p.profileId}#work`}>
                  <Image src={p.url} alt={p.caption ?? ""} width={300} height={300} unoptimized={!canOptimize(p.url)} className="aspect-square w-full rounded-lg object-cover" />
                </Link>
              ))}
            </div>
          </section>
        )}
      </div>
    </AppShell>
  );
}
