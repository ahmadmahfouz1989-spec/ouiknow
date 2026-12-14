"use client";

import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import LocationPicker from "@/components/onboarding/location-picker";
import { BuildingIcon } from "@/components/home-icons";
import { request } from "@/lib/request";
import { shrinkImage } from "@/lib/shrink-image";
import { ui } from "@/lib/ui";

type Business = {
  id: string;
  kind: "company" | "organization";
  name: string;
  logoUrl: string | null;
  description: string;
  website: string;
  instagram: string;
  facebook: string;
  governorateId: string | null;
  districtId: string | null;
  areaId: string | null;
  address: string;
};

/** Logo, name, about, address and links of a business page (phone numbers stay private). */
export default function BusinessEditForm({ business }: { business: Business }) {
  const t = useTranslations("Business");
  const router = useRouter();
  const [form, setForm] = useState(business);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const update = <K extends keyof Business>(key: K, value: Business[K]) => setForm((f) => ({ ...f, [key]: value }));

  async function pickLogo(file: File | undefined) {
    if (!file) return;
    setError(null);
    setUploading(true);
    const data = new FormData();
    data.append("file", await shrinkImage(file, 800));
    const res = await request("/api/account/photo", { method: "POST", body: data });
    const body = await res?.json().catch(() => null);
    setUploading(false);
    if (res?.ok && typeof body?.url === "string") update("logoUrl", body.url);
    else setError(t("logoFailed"));
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const res = await request(`/api/businesses/${business.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        name: form.name,
        logoUrl: form.logoUrl,
        description: form.description,
        website: form.website || null,
        instagram: form.instagram,
        facebook: form.facebook,
        districtId: form.districtId,
        areaId: form.areaId,
        address: form.address,
      }),
    });
    setSaving(false);
    if (!res?.ok) {
      const body = await res?.json().catch(() => null);
      setError(body?.code === "contact" ? t("noPhones") : body?.field === "website" ? t("badWebsite") : t("saveFailed"));
      return;
    }
    router.push(`/b/${business.id}`);
    router.refresh();
  }

  return (
    <form onSubmit={save} className="mx-auto flex w-full max-w-2xl flex-col gap-5 px-4 py-6">
      <h1 className="font-display text-2xl font-bold">{t(business.kind === "organization" ? "editTitleOrganization" : "editTitle")}</h1>

      <div className="flex items-center gap-4">
        <button type="button" onClick={() => fileInput.current?.click()} className="flex size-24 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-surface-sunken text-muted" aria-label={t("logo")}>
          {form.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={form.logoUrl} alt="" className="size-full object-cover" />
          ) : (
            <BuildingIcon className="size-10" />
          )}
        </button>
        <div className="flex flex-col gap-1">
          <button type="button" disabled={uploading} onClick={() => fileInput.current?.click()} className={ui.buttonSecondary + " px-4! py-1.5! text-sm"}>
            {uploading ? t("uploading") : form.logoUrl ? t("changeLogo") : t("addLogo")}
          </button>
          <span className="text-xs text-muted">{t("logoHint")}</span>
        </div>
        <input ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => pickLogo(e.target.files?.[0])} />
      </div>

      <label className="flex flex-col gap-1.5">
        <span className={ui.label}>{t("name")}</span>
        <input dir="auto" maxLength={80} required minLength={2} className={ui.input} value={form.name} onChange={(e) => update("name", e.target.value)} />
      </label>

      <label className="flex flex-col gap-1.5">
        <span className={ui.label}>{t("about")}</span>
        <textarea dir="auto" rows={6} maxLength={2000} className={ui.input} value={form.description} onChange={(e) => update("description", e.target.value)} placeholder={t("aboutPlaceholder")} />
      </label>

      <div className="flex flex-col gap-1.5">
        <span className={ui.label}>{t("where")}</span>
        <LocationPicker
          governorateId={form.governorateId}
          districtId={form.districtId}
          areaId={form.areaId}
          detail=""
          showDetail={false}
          onGovernorate={(id) => setForm((f) => ({ ...f, governorateId: id, districtId: null, areaId: null }))}
          onArea={(districtId, areaId) => setForm((f) => ({ ...f, districtId, areaId }))}
          onDetail={() => {}}
        />
        <input dir="auto" maxLength={160} className={ui.input} value={form.address} onChange={(e) => update("address", e.target.value)} placeholder={t("addressPlaceholder")} />
      </div>

      <div className="flex flex-col gap-3">
        <span className={ui.label}>{t("links")}</span>
        <input dir="ltr" inputMode="url" maxLength={200} className={ui.input} value={form.website} onChange={(e) => update("website", e.target.value)} placeholder={t("websitePlaceholder")} />
        <input dir="ltr" maxLength={200} className={ui.input} value={form.instagram} onChange={(e) => update("instagram", e.target.value)} placeholder="Instagram (@…)" />
        <input dir="ltr" maxLength={200} className={ui.input} value={form.facebook} onChange={(e) => update("facebook", e.target.value)} placeholder="Facebook" />
        <span className="text-xs text-muted">{t("phonesPrivate")}</span>
      </div>

      {error && <p className="text-sm text-danger">{error}</p>}
      <div className="flex gap-2">
        <button type="submit" disabled={saving || uploading} className={ui.buttonPrimary}>
          {saving ? t("saving") : t("save")}
        </button>
        <button type="button" onClick={() => router.push(`/b/${business.id}`)} className={ui.buttonSecondary}>
          {t("cancel")}
        </button>
      </div>
    </form>
  );
}
