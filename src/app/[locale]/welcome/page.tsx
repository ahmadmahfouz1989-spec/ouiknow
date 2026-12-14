import { getTranslations } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import { createClient, currentUser } from "@/lib/supabase/server";
import { getCategories } from "@/lib/categories";
import AppShell from "@/components/app-shell";
import WelcomeClient from "./welcome-client";

/**
 * The first screen after signing up: what brings you here (need help or
 * offer it as an individual, a company or an organization), then which
 * service -- which opens that service's form for that side directly.
 * Someone who already has a profile has answered this, so goes to Home,
 * unless they're adding another role (?add=1).
 */
export default async function WelcomePage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ add?: string }> }) {
  const { locale } = await params;
  // ?add=1: Profile → "Add a role", for someone who already has one.
  const adding = (await searchParams).add === "1";
  const supabase = await createClient();
  const user = await currentUser();
  if (!user) {
    redirect({ href: "/login", locale });
    return;
  }
  // No "About you" here: people first say what they came for, and are asked
  // only what that needs (a name for a delivery; name and phone to ask for a
  // service; nationality too to offer one). Asking everything up front lost
  // four in ten new accounts before they'd seen anything.
  const { count } = await supabase
    .from("generic_profiles")
    .select("id", { count: "exact", head: true })
    .eq("user_id", user.id)
    .neq("status", "draft");
  if (count && !adding) {
    redirect({ href: "/feed", locale });
    return;
  }

  const t = await getTranslations("Welcome");
  const live = (await getCategories()).filter((c) => c.status === "live" && c.href);

  return (
    <AppShell active="feed">
      <div className="mx-auto w-full max-w-lg px-4 py-6 sm:px-6 sm:py-10">
        <WelcomeClient
          categories={live.map((c) => ({ slug: c.slug, icon: c.icon, name: locale === "ar" ? c.name_ar : c.name_en }))}
          title={t("title")}
          adding={adding}
        />
      </div>
    </AppShell>
  );
}
