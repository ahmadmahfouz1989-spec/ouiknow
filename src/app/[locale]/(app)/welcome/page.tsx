import { redirect } from "@/i18n/navigation";
import { currentUser } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCategories } from "@/lib/categories";
import { districtGroups } from "@/lib/region-places";
import { safeReturnPath } from "@/lib/return-path";
import WelcomeClient, { type WelcomeStage } from "./welcome-client";

/**
 * Right after signing up: the last of sign-up (name, area, offers and
 * news), then one question -- "What brings you here?": need a service
 * (straight to Home, on their area) or offer one (freelancer, business or
 * organization, then which service). Someone who has answered goes on to
 * Home, unless they came to add a provider profile (?offer=1) or another
 * role (?add=1).
 */
export default async function WelcomePage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ add?: string; offer?: string; next?: string }> }) {
  const { locale } = await params;
  const sp = await searchParams;
  const user = await currentUser();
  if (!user) {
    redirect({ href: "/signup", locale });
    return;
  }
  const next = safeReturnPath(sp.next ?? null);
  const db = createAdminClient();
  const [{ data: me }, categories, groups] = await Promise.all([
    db.from("users").select("full_name, area_id, intent, offers_opt_in").eq("id", user.id).maybeSingle(),
    getCategories(),
    districtGroups(locale),
  ]);
  const offering = sp.offer === "1";
  const adding = sp.add === "1";
  const needsSetup = !me?.full_name?.trim() || !me?.area_id;

  if (!needsSetup && me?.intent && !offering && !adding) {
    redirect({ href: next ?? "/feed", locale });
    return;
  }
  const stage: WelcomeStage = needsSetup ? "setup" : offering ? "offer" : "choose";
  // A name Google or Apple gave, to start from.
  const suggestedName = me?.full_name?.trim() || (typeof user.user_metadata?.full_name === "string" ? user.user_metadata.full_name : "") || "";

  const live = categories.filter((c) => c.status === "live" && c.href);
  return (
    <div className="mx-auto w-full max-w-lg px-4 py-6 sm:px-6 sm:py-10">
      <WelcomeClient
        initialStage={stage}
        afterSetup={offering ? "offer" : me?.intent && !adding ? "done" : "choose"}
        categories={live.map((c) => ({ slug: c.slug, icon: c.icon, nameEn: c.name_en, nameAr: c.name_ar }))}
        groups={groups}
        initial={{ fullName: suggestedName, areaId: me?.area_id ?? "", offers: me?.offers_opt_in ?? false }}
        next={next}
        adding={adding || offering}
      />
    </div>
  );
}
