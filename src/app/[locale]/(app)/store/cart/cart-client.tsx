"use client";

import { useState } from "react";
import Image from "next/image";
import { useLocale, useTranslations } from "next-intl";
import { Link, useRouter } from "@/i18n/navigation";
import { stockOf, variantLabel, type Catalog } from "@/lib/store-catalog";
import { useCart } from "@/components/store/cart";
import { usd } from "@/components/store/money";
import LocationPicker from "@/components/onboarding/location-picker";
import { canOptimize } from "@/lib/image-src";
import { request } from "@/lib/request";
import { ui } from "@/lib/ui";

export default function CartClient({ catalog, signedIn, name: initialName, phone: initialPhone }: { catalog: Catalog; signedIn: boolean; name: string; phone: string }) {
  const t = useTranslations("Store");
  const locale = useLocale();
  const ar = locale === "ar";
  const router = useRouter();
  const cart = useCart();
  const [governorateId, setGovernorateId] = useState<string | null>(null);
  const [districtId, setDistrictId] = useState<string | null>(null);
  const [areaId, setAreaId] = useState<string | null>(null);
  const [address, setAddress] = useState("");
  const [name, setName] = useState(initialName);
  const [phone, setPhone] = useState(initialPhone);
  const [note, setNote] = useState("");
  const [placing, setPlacing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const byId = new Map(catalog.products.map((p) => [p.id, p]));
  // A line whose product (or option) is gone, or a product that now needs an option picked, is left out.
  const lines = cart.lines
    .map((l) => {
      const product = byId.get(l.productId);
      const variant = product?.variants.find((v) => v.id === l.variantId) ?? null;
      return { ...l, variantId: l.variantId ?? null, product, variant };
    })
    .filter((l) => l.product && (l.product.variants.length ? !!l.variant : !l.variantId));
  const gone = cart.lines.length - lines.length;
  const itemsTotal = Math.round(lines.reduce((sum, l) => sum + l.product!.priceUsd * l.quantity, 0) * 100) / 100;
  const fee = catalog.freeDeliveryOverUsd !== null && itemsTotal >= catalog.freeDeliveryOverUsd ? 0 : catalog.deliveryFeeUsd;
  const total = itemsTotal + fee;

  async function place() {
    setError(null);
    if (!districtId) return setError(t("needArea"));
    if (address.trim().length < 3) return setError(t("needAddress"));
    if (name.trim().length < 2 || phone.trim().length < 6) return setError(t("needContact"));
    setPlacing(true);
    const res = await request("/api/store/orders", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        lines: lines.map((l) => ({ productId: l.productId, variantId: l.variantId, quantity: l.quantity })),
        dropoffDistrictId: districtId,
        dropoffAreaId: areaId,
        dropoffAddress: address.trim(),
        contactName: name.trim(),
        contactPhone: phone.trim(),
        note: note.trim() || undefined,
      }),
    });
    const body = await res?.json().catch(() => null);
    setPlacing(false);
    if (!res?.ok) {
      const code = body?.code as string | undefined;
      const product = body?.productId ? byId.get(body.productId) : null;
      const productName = product ? (ar ? product.nameAr : product.nameEn) : "";
      setError(
        code === "needs_option"
          ? t("errorNeedsOption", { name: productName })
          : code === "out_of_stock"
          ? t("errorOutOfStock", { name: productName })
          : code === "unavailable"
            ? t("errorUnavailable", { name: productName })
            : code === "closed"
              ? t("closed")
              : body?.field === "contactPhone"
                ? t("needContact")
                : t("errorGeneric"),
      );
      return;
    }
    cart.clear();
    router.push(`/store/orders/${body.order.id}?placed=1`);
  }

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-5 px-4 py-6">
      <div className="flex items-center justify-between">
        <h1 className="font-display text-2xl font-bold">{t("cart")}</h1>
        <Link href="/store" className={ui.link + " text-sm"}>
          {t("keepShopping")}
        </Link>
      </div>

      {gone > 0 && <p className="text-sm text-muted">{t("someGone")}</p>}
      {lines.length === 0 ? (
        <p className="py-10 text-center text-sm text-muted">{t("cartEmpty")}</p>
      ) : (
        <>
          <ul className={ui.card + " flex flex-col divide-y divide-border"}>
            {lines.map(({ product: p, variant, variantId, quantity }) => {
              const photo = variant?.photoUrl ?? p!.photoUrls[0];
              const stock = stockOf(p!, variantId);
              return (
              <li key={`${p!.id}|${variantId ?? ""}`} className="flex items-center gap-3 p-3">
                <div className="relative size-16 shrink-0 overflow-hidden rounded-lg bg-surface-sunken">
                  {photo && <Image src={photo} alt="" fill unoptimized={!canOptimize(photo)} sizes="64px" className="object-cover" />}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold" dir="auto">
                    {ar ? p!.nameAr : p!.nameEn}
                  </p>
                  {variant && <p className="truncate text-xs text-muted">{variantLabel(variant, ar)}</p>}
                  <p className="text-sm text-muted">{usd(p!.priceUsd)}</p>
                </div>
                <div className="flex items-center gap-2">
                  <button type="button" onClick={() => cart.setQuantity(p!.id, quantity - 1, variantId)} className="grid size-8 place-items-center rounded-full border border-border" aria-label={t("less")}>
                    −
                  </button>
                  <span className="w-5 text-center tabular-nums">{quantity}</span>
                  <button type="button" disabled={stock !== null && quantity >= stock} onClick={() => cart.add(p!.id, variantId)} className="grid size-8 place-items-center rounded-full border border-border disabled:opacity-40" aria-label={t("more")}>
                    +
                  </button>
                </div>
              </li>
              );
            })}
          </ul>

          <dl className={ui.card + " grid grid-cols-[1fr_auto] gap-y-1.5 p-4 text-sm"}>
            <dt className="text-muted">{t("items")}</dt>
            <dd className="tabular-nums">{usd(itemsTotal)}</dd>
            <dt className="text-muted">{t("delivery")}</dt>
            <dd className="tabular-nums">{fee === 0 ? t("free") : usd(fee)}</dd>
            <dt className="font-semibold">{t("total")}</dt>
            <dd className="font-bold tabular-nums">{usd(total)}</dd>
            <dd className="col-span-2 text-xs text-muted">{t("cashOnDelivery")}</dd>
          </dl>

          {!signedIn ? (
            <Link href="/login?next=/store/cart" className={ui.buttonPrimary + " text-center"}>
              {t("signInToOrder")}
            </Link>
          ) : (
            <section className="flex flex-col gap-3">
              <h2 className="font-display text-lg font-semibold">{t("deliverTo")}</h2>
              <LocationPicker
                governorateId={governorateId}
                districtId={districtId}
                areaId={areaId}
                detail=""
                showDetail={false}
                onGovernorate={(id) => {
                  setGovernorateId(id);
                  setDistrictId(null);
                  setAreaId(null);
                }}
                onArea={(d, a) => {
                  setDistrictId(d);
                  setAreaId(a);
                }}
                onDetail={() => {}}
              />
              <input dir="auto" maxLength={300} className={ui.input} value={address} onChange={(e) => setAddress(e.target.value)} placeholder={t("addressPlaceholder")} />
              <div className="grid gap-3 sm:grid-cols-2">
                <input dir="auto" maxLength={80} className={ui.input} value={name} onChange={(e) => setName(e.target.value)} placeholder={t("namePlaceholder")} />
                <input type="tel" inputMode="tel" maxLength={30} className={ui.input} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder={t("phonePlaceholder")} />
              </div>
              <textarea dir="auto" rows={2} maxLength={500} className={ui.input} value={note} onChange={(e) => setNote(e.target.value)} placeholder={t("notePlaceholder")} />
              {error && <p className="text-sm text-danger">{error}</p>}
              <button type="button" disabled={placing || !catalog.open} onClick={place} className={ui.buttonPrimary}>
                {placing ? t("placing") : t("placeOrder", { total: usd(total) })}
              </button>
              <p className="text-xs text-muted">{t("phoneHint")}</p>
            </section>
          )}
        </>
      )}
    </div>
  );
}
