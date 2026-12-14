"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { ui } from "@/lib/ui";
import { Avatar } from "@/app/[locale]/(app)/feed/feed-shared";

type Rider = { profileId: string; name: string; photoUrl: string | null; rating: { average: number | null; count: number }; distanceKm: number | null };

/**
 * "Send to a rider": the riders who could take this order now, nearest
 * first; picking one sends it to them alone (the customer's version also
 * puts it in their chat with Accept and Reject). `send` does the request
 * and says whether it worked.
 */
export default function SendToRider({ orderId, send, busy }: { orderId: string; send: (profileId: string) => Promise<boolean>; busy: boolean }) {
  const t = useTranslations("Orders");
  const [open, setOpen] = useState(false);
  const [riders, setRiders] = useState<Rider[] | null>(null);
  const [picked, setPicked] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let gone = false;
    fetch(`/api/errand-orders/riders?orderId=${orderId}`)
      .then((r) => (r.ok ? r.json() : { riders: [] }))
      .then((d: { riders: Rider[] }) => !gone && setRiders(d.riders ?? []))
      .catch(() => !gone && setRiders([]));
    return () => {
      gone = true;
    };
  }, [open, orderId]);

  if (!open) {
    return (
      <button
        type="button"
        disabled={busy}
        className={ui.buttonSecondary}
        onClick={() => {
          setRiders(null);
          setOpen(true);
        }}
      >
        {t("shareToRider")}
      </button>
    );
  }

  return (
    <div className={ui.card + " flex w-full flex-col gap-3 p-4"}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-medium text-ink">{t("shareToRider")}</p>
          <p className="text-sm text-muted">{t("shareToRiderHint")}</p>
        </div>
        <button type="button" className="text-sm font-medium text-muted hover:text-ink" onClick={() => setOpen(false)}>
          {t("shareClose")}
        </button>
      </div>
      {riders === null ? (
        <p className="text-sm text-muted">{t("ridersLoading")}</p>
      ) : riders.length === 0 ? (
        <p className="text-sm text-muted">{t("ridersNone")}</p>
      ) : (
        <div role="radiogroup" aria-label={t("shareToRider")} className="-m-1 flex max-h-72 flex-col gap-2 overflow-y-auto p-1">
          {riders.map((r) => (
            <button
              key={r.profileId}
              type="button"
              role="radio"
              aria-checked={picked === r.profileId}
              onClick={() => setPicked(r.profileId)}
              className={ui.card + " flex items-center gap-3 p-3 text-start" + (picked === r.profileId ? " ring-2 ring-primary" : "")}
            >
              <Avatar photoUrl={r.photoUrl} name={r.name} size={40} />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate font-medium text-ink">{r.name}</span>
                <span className="text-xs text-muted">
                  {[r.rating.average !== null ? `★ ${r.rating.average.toFixed(1)} (${r.rating.count})` : null, r.distanceKm !== null ? t("askedKm", { km: r.distanceKm }) : null]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </span>
            </button>
          ))}
        </div>
      )}
      <button
        type="button"
        disabled={busy || !picked}
        className={ui.buttonPrimary + " self-start"}
        onClick={async () => {
          if (picked && (await send(picked))) {
            setOpen(false);
            setPicked(null);
          }
        }}
      >
        {t("shareSend")}
      </button>
    </div>
  );
}
