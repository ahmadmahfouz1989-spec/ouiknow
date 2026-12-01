import { getFormatter, getTranslations } from "next-intl/server";
import { Link, redirect } from "@/i18n/navigation";
import AppShell from "@/components/app-shell";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { storeOrderStatus } from "@/lib/store";
import { usd } from "@/components/store/money";
import { ui } from "@/lib/ui";

/** The customer's Store orders, newest first. */
export default async function StoreOrdersPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    redirect({ href: "/login?next=/store/orders", locale });
    return;
  }
  const t = await getTranslations("Store");
  const format = await getFormatter();
  const { data: orders } = await createAdminClient()
    .from("store_orders")
    .select("id, number, status, total_usd, created_at, errand_orders(status)")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(50);
  return (
    <AppShell active="feed">
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-4 px-4 py-6">
        <h1 className="font-display text-2xl font-bold">{t("myOrders")}</h1>
        {!orders?.length && <p className="text-sm text-muted">{t("noOrders")}</p>}
        <ul className="flex flex-col gap-2">
          {orders?.map((o) => (
            <li key={o.id}>
              <Link href={`/store/orders/${o.id}`} className={ui.cardHover + " flex items-center justify-between gap-3 p-4"}>
                <span>
                  <span className="block font-semibold">{t("orderNumber", { number: o.number })}</span>
                  <span className="block text-xs text-muted">{format.dateTime(new Date(o.created_at), { dateStyle: "medium" })}</span>
                </span>
                <span className="text-end">
                  <span className="block text-sm font-semibold">{usd(Number(o.total_usd), locale)}</span>
                  <span className="block text-xs text-muted">{t(`status_${storeOrderStatus(o, o.errand_orders?.status ?? null)}`)}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </AppShell>
  );
}
