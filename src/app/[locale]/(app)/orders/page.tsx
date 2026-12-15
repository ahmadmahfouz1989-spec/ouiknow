import { getTranslations } from "next-intl/server";
import { Link, redirect } from "@/i18n/navigation";
import { ui } from "@/lib/ui";
import CategoryIcon from "@/components/category-icon";
import { ChevronIcon } from "@/components/home-icons";
import { createClient, currentUser } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { storeOrderStatus } from "@/lib/store";
import { usd } from "@/components/store/money";
import OrdersClient from "./orders-client";

/**
 * Activity: Delivery & Errands orders and repair quotes (the customer's,
 * and the requests reaching a provider), then the requests they've made in
 * each service and their posts -- what they've asked for, in one place.
 */
export default async function OrdersPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  const { locale } = await params;
  const { tab } = await searchParams;
  const supabase = await createClient();
  const user = await currentUser();
  if (!user) redirect({ href: "/login", locale });

  const [t, tStore] = await Promise.all([getTranslations("Orders"), getTranslations("Store")]);
  const [{ data: requests }, { data: storeOrders }] = await Promise.all([
    supabase.from("generic_profiles").select("id, categories(slug, name_en, name_ar, icon)").eq("user_id", user!.id).eq("role", "seeker").neq("status", "draft"),
    // Store orders: Placed → Preparing → With the rider → Delivered.
    createAdminClient()
      .from("store_orders")
      .select("id, number, status, total_usd, created_at, errand_orders(status)")
      .eq("user_id", user!.id)
      .order("created_at", { ascending: false })
      .limit(4),
  ]);

  return (
    <>
      <OrdersClient initialTab={tab === "provider" ? "provider" : "seeker"} />
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-3 px-4 pb-8">
        {(storeOrders ?? []).length > 0 && (
          <section className="flex flex-col gap-2">
            <div className="flex items-baseline justify-between">
              <h2 className="font-display text-lg font-semibold text-ink">{t("storeOrders")}</h2>
              {(storeOrders ?? []).length > 3 && (
                <Link href="/store/orders" className="text-sm font-medium text-primary">
                  {tStore("seeAll")}
                </Link>
              )}
            </div>
            <div className={ui.card + " divide-y divide-border"}>
              {(storeOrders ?? []).slice(0, 3).map((o) => {
                const status = storeOrderStatus(o, o.errand_orders?.status ?? null);
                return (
                  <Link key={o.id} href={`/store/orders/${o.id}`} className="flex items-center gap-3 p-3 transition hover:bg-surface-sunken">
                    <span className="flex-1">
                      <span className="block font-medium text-ink">{tStore("orderNumber", { number: o.number })}</span>
                      <span className="block text-xs text-muted">{usd(Number(o.total_usd))}</span>
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                        status === "delivered" ? "bg-success-soft text-success" : status === "cancelled" ? "bg-surface-sunken text-muted" : "bg-primary-soft text-primary"
                      }`}
                    >
                      {tStore(`status_${status}`)}
                    </span>
                    <ChevronIcon className="h-4 w-4 shrink-0 text-muted" />
                  </Link>
                );
              })}
            </div>
          </section>
        )}
        {(requests ?? []).length > 0 && (
          <section className="flex flex-col gap-2">
            <h2 className="font-display text-lg font-semibold text-ink">{t("yourRequests")}</h2>
            <p className="-mt-1 text-sm text-muted">{t("yourRequestsHint")}</p>
            <div className={ui.card + " divide-y divide-border"}>
              {(requests ?? []).map((r) =>
                r.categories ? (
                  <Link key={r.id} href={`/categories/${r.categories.slug}/dashboard`} className="flex items-center gap-3 p-3 transition hover:bg-surface-sunken">
                    <CategoryIcon name={r.categories.icon} className="h-6 w-6 shrink-0 text-muted" />
                    <span className="flex-1 font-medium text-ink">{locale === "ar" ? r.categories.name_ar : r.categories.name_en}</span>
                    <ChevronIcon className="h-4 w-4 shrink-0 text-muted" />
                  </Link>
                ) : null,
              )}
            </div>
          </section>
        )}
        <Link href="/requests" className={ui.card + " flex items-center gap-3 p-3 transition hover:bg-surface-sunken"}>
          <span className="flex-1 font-medium text-ink">{t("yourPosts")}</span>
          <ChevronIcon className="h-4 w-4 shrink-0 text-muted" />
        </Link>
      </div>
    </>
  );
}
