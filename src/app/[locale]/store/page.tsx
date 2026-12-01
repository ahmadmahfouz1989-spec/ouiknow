import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import AppShell from "@/components/app-shell";
import { createAdminClient } from "@/lib/supabase/admin";
import { loadCatalog } from "@/lib/store";
import StoreClient from "./store-client";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Store" });
  return { title: t("title"), description: t("subtitle") };
}

/** ouiKnow Store: products ouiKnow chose, delivered by riders on ouiKnow, cash on delivery. Open to everyone; ordering needs an account. */
export default async function StorePage() {
  const catalog = await loadCatalog(createAdminClient());
  return (
    <AppShell active="feed">
      <StoreClient catalog={catalog} />
    </AppShell>
  );
}
