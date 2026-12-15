import { notFound } from "next/navigation";
import type { Metadata } from "next";
import BackButton from "@/components/back-button";
import { createAdminClient } from "@/lib/supabase/admin";
import { isSoldOut, loadCatalog, type CatalogProduct } from "@/lib/store";
import ProductView from "./product-view";

async function find(id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const catalog = await loadCatalog(createAdminClient());
  const product = catalog.products.find((p) => p.id === id);
  return product ? { catalog, product } : null;
}

/** Up to six others from the same section (in stock first), topped up from the rest of the store. */
function similarTo(p: CatalogProduct, all: CatalogProduct[]): CatalogProduct[] {
  const others = all.filter((x) => x.id !== p.id);
  const rank = (x: CatalogProduct) => (x.sectionId === p.sectionId ? 0 : 2) + (isSoldOut(x) ? 1 : 0);
  return others.sort((a, b) => rank(a) - rank(b)).slice(0, 6);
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
    <>
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-4 py-6">
        <BackButton />
        <ProductView product={found.product} open={found.catalog.open} similar={similarTo(found.product, found.catalog.products)} />
      </div>
    </>
  );
}
