"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import { request } from "@/lib/request";

/** Cancel, in two taps, while the order hasn't gone out to a rider. */
export default function CancelStoreOrder({ orderId }: { orderId: string }) {
  const t = useTranslations("Store");
  const router = useRouter();
  const [armed, setArmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function cancel() {
    setBusy(true);
    const res = await request(`/api/store/orders/${orderId}`, { method: "DELETE" });
    setBusy(false);
    if (!res?.ok) return setError(t("cancelTooLate"));
    router.refresh();
  }
  return (
    <div className="flex flex-col gap-1">
      <button type="button" disabled={busy} onClick={() => (armed ? cancel() : setArmed(true))} className="self-start rounded-full px-4 py-1.5 text-sm font-medium text-danger hover:bg-danger/10">
        {armed ? t("cancelConfirm") : t("cancelOrder")}
      </button>
      {error && <p className="text-sm text-danger">{error}</p>}
    </div>
  );
}
