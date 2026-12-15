"use client";

import { useState, useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import AreaSelect from "@/components/area-select";
import type { DistrictGroup } from "@/lib/region-places";
import { request } from "@/lib/request";
import { ui } from "@/lib/ui";

const LATER_KEY = "ok_area_later";
const noSubscribe = () => () => {};

/**
 * For accounts made before sign-up asked where people are: one small
 * question, the next time they open the app. "Later" hides it until the
 * app is opened again.
 */
export default function AreaPrompt({ groups }: { groups: DistrictGroup[] }) {
  const t = useTranslations("AreaPrompt");
  const router = useRouter();
  const [areaId, setAreaId] = useState("");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [hidden, setHidden] = useState(false);
  // "Later" lasts until the app is opened again (this tab's storage; not known on the server).
  const saidLater = useSyncExternalStore(
    noSubscribe,
    () => window.sessionStorage.getItem(LATER_KEY) === "1",
    () => false,
  );

  if (hidden || saidLater) return null;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!areaId) return;
    setBusy(true);
    setFailed(false);
    const res = await request("/api/account/setup", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ areaId }) });
    setBusy(false);
    if (!res?.ok) return setFailed(true);
    setHidden(true);
    router.refresh();
  }

  function later() {
    window.sessionStorage.setItem(LATER_KEY, "1");
    setHidden(true);
  }

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="area-prompt-title" className="fixed inset-0 z-[90] flex items-end justify-center bg-ink/40 p-4 sm:items-center">
      <form onSubmit={save} className={ui.card + " flex w-full max-w-sm flex-col gap-3 p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]"}>
        <h2 id="area-prompt-title" className="font-display text-lg font-bold">
          {t("title")}
        </h2>
        <p className="text-sm text-muted">{t("body")}</p>
        <AreaSelect groups={groups} value={areaId} onChange={setAreaId} placeholder={t("placeholder")} />
        {failed && <p className="text-sm text-danger">{t("failed")}</p>}
        <div className="flex gap-2">
          <button type="button" onClick={later} className={ui.buttonGhost + " flex-1"}>
            {t("later")}
          </button>
          <button type="submit" disabled={busy || !areaId} className={ui.buttonPrimary + " flex-1"}>
            {busy ? t("saving") : t("save")}
          </button>
        </div>
      </form>
    </div>
  );
}
