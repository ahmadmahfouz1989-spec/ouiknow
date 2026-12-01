import { notFound } from "next/navigation";
import type { Metadata } from "next";
import AppShell from "@/components/app-shell";
import BackButton from "@/components/back-button";
import { createAdminClient } from "@/lib/supabase/admin";
import { loadCatalog } from "@/lib/store";
import ProductView from "./product-view";

async function find(id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const catalog = await loadCatalog(createAdminClient());
  const product = catalog.products.find((p) => p.id === id);
  return product ? { catalog, product } : null;
}

export async function generateMetadata({ params }: { params: Promise<{ locale: string; id: string }> }): Promise<Metadata> {
  const { locale, id } = await params;
  const found = await find(id);
  if (!found) return {};
  const p = found.product;
  const name = locale === "ar" ? p.nameAr : p.nameEn;
  return { title: `${name} · ouiKnow Store`, openGraph: { title: name, images: p.photoUrls[0] ? [{ url: p.photoUrls[0] }] : undefined } };
}

export default async function ProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const found = await find(id);
  if (!found) notFound();
  return (
    <AppShell active="feed">
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-4 py-6">
        <BackButton />
        <ProductView product={found.product} open={found.catalog.open} />
      </div>
    </AppShell>
  );
}
