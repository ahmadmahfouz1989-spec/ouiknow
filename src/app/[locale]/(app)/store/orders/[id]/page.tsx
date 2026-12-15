import { notFound } from "next/navigation";
import { getFormatter, getTranslations } from "next-intl/server";
import { Link, redirect } from "@/i18n/navigation";
import BackButton from "@/components/back-button";
import { currentUser } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { storeOrderStatus, type StoreOrderStatus } from "@/lib/store";
import { usd } from "@/components/store/money";
import { ui } from "@/lib/ui";
import CancelStoreOrder from "./cancel-button";

const STEPS: StoreOrderStatus[] = ["placed", "confirmed", "dispatched", "delivered"];

/** One Store order: what's in it, where it's going, how far along it is, and its delivery once a rider has it. */
export default async function StoreOrderPage({ params, searchParams }: { params: Promise<{ locale: string; id: string }>; searchParams: Promise<{ placed?: string }> }) {
  const { locale, id } = await params;
  const { placed } = await searchParams;
  const user = await currentUser();
  if (!user) {
    redirect({ href: `/login?next=/store/orders/${id}`, locale });
    return;
  }
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { data: o } = await createAdminClient()
    .from("store_orders")
    .select("*, store_order_items(name_en, name_ar, variant_en, variant_ar, photo_url, unit_price_usd, quantity), errand_orders(id, status)")
    .eq("id", id)
    .eq("user_id", user.id)
    .maybeSingle();
  if (!o) notFound();
  const t = await getTranslations("Store");
  const format = await getFormatter();
  const ar = locale === "ar";
  const status = storeOrderStatus(o, o.errand_orders?.status ?? null);
  const reached = STEPS.indexOf(status);

  return (
    <>
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-4 px-4 py-6">
        <BackButton />
        {placed && <p className={ui.card + " bg-success-soft p-4 text-sm font-medium"}>{t("placedThanks")}</p>}
        <div className="flex items-baseline justify-between gap-3">
          <h1 className="font-display text-2xl font-bold">{t("orderNumber", { number: o.number })}</h1>
          <span className="text-sm text-muted">{format.dateTime(new Date(o.created_at), { dateStyle: "medium", timeStyle: "short" })}</span>
        </div>

        {status === "cancelled" ? (
          <p className={ui.card + " p-4 text-sm"}>{t("status_cancelled")}</p>
        ) : (
          <ol className={ui.card + " flex flex-col gap-2 p-4"}>
            {STEPS.map((s, i) => (
              <li key={s} className={`flex items-center gap-2 text-sm ${i <= reached ? "text-ink" : "text-muted"}`}>
                <span className={`grid size-5 place-items-center rounded-full text-xs ${i <= reached ? "bg-success text-surface" : "bg-surface-sunken"}`}>{i <= reached ? "✓" : ""}</span>
                {t(`step_${s}`)}
              </li>
            ))}
          </ol>
        )}

        {o.errand_orders && status === "dispatched" && (
          <Link href={`/orders/${o.errand_orders.id}`} className={ui.buttonPrimary + " text-center"}>
            {t("trackDelivery")}
          </Link>
        )}

        <ul className={ui.card + " flex flex-col divide-y divide-border"}>
          {o.store_order_items.map((i, n) => (
            <li key={n} className="flex items-center justify-between gap-3 p-3 text-sm">
              <span dir="auto">
                {i.quantity} × {ar ? i.name_ar : i.name_en}
                {(ar ? (i.variant_ar ?? i.variant_en) : i.variant_en) && <span className="text-muted"> · {ar ? (i.variant_ar ?? i.variant_en) : i.variant_en}</span>}
              </span>
              <span className="tabular-nums">{usd(Number(i.unit_price_usd) * i.quantity)}</span>
            </li>
          ))}
          <li className="flex justify-between p-3 text-sm text-muted">
            <span>{t("delivery")}</span>
            <span className="tabular-nums">{Number(o.delivery_fee_usd) === 0 ? t("free") : usd(Number(o.delivery_fee_usd))}</span>
          </li>
          <li className="flex justify-between p-3 font-semibold">
            <span>{t("totalCash")}</span>
            <span className="tabular-nums">{usd(Number(o.total_usd))}</span>
          </li>
        </ul>

        <p className="text-sm text-muted" dir="auto">
          {t("deliverTo")}: {o.dropoff_address}
        </p>
        {(o.status === "placed" || o.status === "confirmed") && <CancelStoreOrder orderId={o.id} />}
      </div>
    </>
  );
}
