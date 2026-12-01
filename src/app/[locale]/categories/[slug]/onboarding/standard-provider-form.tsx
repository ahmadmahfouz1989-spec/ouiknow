"use client";

import { useState } from "react";
import { withPresetType } from "@/lib/business-profile";
import { useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import { initialFullName } from "@/lib/draft-profile";
import EditShell from "@/components/onboarding/edit-shell";
import AccountBasicsLine from "@/components/onboarding/account-basics-line";
import { useFormDraft } from "@/components/onboarding/use-form-draft";
import FieldLabel from "@/components/onboarding/field-label";
import SectionHeading from "@/components/onboarding/section-heading";
import LocationPicker from "@/components/onboarding/location-picker";
import DistrictCoverage from "@/components/onboarding/district-coverage";
import IdDocumentField from "@/components/onboarding/id-document-field";
import RateField, { EMPTY_RATE, ratePayload, rateState, type RateState } from "@/components/onboarding/rate-field";
import SuggestSpecialization from "@/components/suggest-specialization";
import { STANDARD_PROVIDER_TYPES, standardProviderSchema, type StandardProviderType } from "@/lib/validation/standard";
import { CATEGORY_RATE_UNITS } from "@/lib/validation/rate";
import { LICENSED_CATEGORY_SLUGS } from "@/lib/category-slugs";
import { isBusinessType } from "@/lib/business-profile";
import { fieldErrorsFor, requiredProgress, scrollToFirstError } from "@/lib/form-errors";
import { request } from "@/lib/request";
import { ui } from "@/lib/ui";

// One provider form for every standard category (legal, engineering,
// medical, ...): who offers it, which of the category's subcategories, and
// the usual where / how soon / price. The subcategories come from the
// database, with "Can't find yours?" under them.

type FormState = {
  providerType: StandardProviderType | "";
  fullName: string;
  contactPhone: string;
  locationId: string | null;
  locationDetail: string;
  districtId: string | null;
  areaId: string | null;
  coverDistrictIds: string[];
  subcategories: string[];
  yearsExperience: string;
  worksRemotely: boolean;
  takesUrgentJobs: boolean;
  shortIntro: string;
  rate: RateState;
};

const initialState: FormState = {
  providerType: "",
  fullName: "",
  contactPhone: "",
  locationId: null,
  locationDetail: "",
  districtId: null,
  areaId: null,
  coverDistrictIds: [],
  subcategories: [],
  yearsExperience: "",
  worksRemotely: false,
  takesUrgentJobs: false,
  shortIntro: "",
  rate: EMPTY_RATE,
};

type ExistingProfile = {
  id: string;
  full_name: string;
  location_id: string | null;
  attributes: Record<string, unknown>;
  contact_phone: string | null;
  status: string;
  profile_photo_url?: string | null;
};

function stateFromExisting(p: ExistingProfile): FormState {
  const a = p.attributes;
  return {
    providerType: (a.providerType as StandardProviderType) ?? "",
    fullName: initialFullName(p),
    contactPhone: p.contact_phone ?? "",
    locationId: p.location_id,
    locationDetail: (a.locationDetail as string) ?? "",
    districtId: (a.districtId as string) ?? null,
    areaId: (a.areaId as string) ?? null,
    coverDistrictIds: (a.coverDistrictIds as string[]) ?? [],
    subcategories: (a.subcategories as string[]) ?? [],
    yearsExperience: typeof a.yearsExperience === "number" ? String(a.yearsExperience) : "",
    worksRemotely: !!a.worksRemotely,
    takesUrgentJobs: !!a.takesUrgentJobs,
    shortIntro: (a.shortIntro as string) ?? "",
    rate: rateState(a.rate),
  };
}

export default function StandardProviderForm({
  categorySlug,
  initialProfile,
  onBack,
  providerType: presetType,
  subcategories = [],
}: {
  categorySlug: string;
  initialProfile: ExistingProfile | null;
  onBack?: () => void;
  /** From the welcome screen's account type: start as a company or organization. */
  providerType?: string;
  subcategories?: string[];
}) {
  const t = useTranslations("StandardOnboarding");
  const tw = useTranslations("Wizard");
  const tSub = useTranslations(`Subcategories.${categorySlug}` as never) as unknown as (key: string) => string;
  const router = useRouter();
  const isEdit = !!initialProfile;
  const isRealEdit = isEdit && initialProfile!.status !== "draft";
  const licensed = LICENSED_CATEGORY_SLUGS.includes(categorySlug);
  const [form, setForm] = useState(() => withPresetType(initialProfile ? stateFromExisting(initialProfile) : initialState, presetType, STANDARD_PROVIDER_TYPES));
  const draft = useFormDraft(`form-draft:${categorySlug}:provider:${initialProfile?.id ?? "new"}`, form, setForm);
  const [photoUrl] = useState(initialProfile?.profile_photo_url ?? null);
  // The person's own name (from "About you"), sent when they offer it themselves.
  const [personName, setPersonName] = useState("");
  const [licenseStatus, setLicenseStatus] = useState<string | null>(null);
  const [licenseMissing, setLicenseMissing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [showErrors, setShowErrors] = useState(false);

  function update<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  // Becoming a company or organization: its own name is typed fresh, not the person's.
  function pickType(type: StandardProviderType) {
    setForm((f) => ({ ...f, providerType: type, fullName: isBusinessType(type) && !isBusinessType(f.providerType) ? "" : f.fullName }));
  }

  function toggleSub(code: string) {
    setForm((f) => ({ ...f, subcategories: f.subcategories.includes(code) ? f.subcategories.filter((c) => c !== code) : [...f.subcategories, code] }));
  }

  const business = isBusinessType(form.providerType);
  const payload = {
    categorySlug,
    role: "provider" as const,
    fullName: business ? form.fullName : personName || form.fullName,
    contactPhone: form.contactPhone || undefined,
    locationId: form.locationId,
    locationDetail: form.locationDetail,
    districtId: form.districtId ?? undefined,
    areaId: form.areaId,
    coverDistrictIds: form.coverDistrictIds.filter((id) => id !== form.districtId),
    providerType: form.providerType || undefined,
    subcategories: form.subcategories,
    yearsExperience: form.yearsExperience === "" ? undefined : Number(form.yearsExperience),
    worksRemotely: form.worksRemotely,
    takesUrgentJobs: form.takesUrgentJobs,
    shortIntro: form.shortIntro.trim() || undefined,
    rate: ratePayload(form.rate),
  };
  const fieldErrors = showErrors ? fieldErrorsFor(standardProviderSchema, payload) : {};
  const progress = requiredProgress(standardProviderSchema, payload);

  async function handleSave() {
    setError(null);
    const parsed = standardProviderSchema.safeParse(payload);
    const noLicense = licensed && !licenseStatus;
    setLicenseMissing(noLicense);
    if (!parsed.success || noLicense) {
      setShowErrors(true);
      scrollToFirstError();
      return;
    }
    setSubmitting(true);
    const res = await request("/api/generic-profile", {
      method: isEdit ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...payload, profilePhotoUrl: photoUrl ?? undefined }),
    });
    setSubmitting(false);
    if (!res || !res.ok) {
      setError(tw("genericError"));
      return;
    }
    draft.clear();
    router.push(`/categories/${categorySlug}/dashboard`);
    router.refresh();
  }

  const shown = [...subcategories, ...form.subcategories.filter((c) => !subcategories.includes(c))];

  return (
    <EditShell
      progress={progress}
      restored={draft.restored}
      title={isRealEdit ? t("editTitle") : t("createTitle")}
      saveLabel={isRealEdit ? undefined : tw("submitProfile")}
      error={error ?? (Object.keys(fieldErrors).length > 0 || licenseMissing ? tw("fixHighlighted") : null)}
      onCancel={() => {
        draft.clear();
        router.push(`/categories/${categorySlug}/dashboard`);
      }}
      onSave={handleSave}
      onBack={onBack}
      backLabel={tw("changeRole")}
      submitting={submitting}
    >
      <div className="flex flex-col gap-3">
        <SectionHeading>{t("whoTitle")}</SectionHeading>
        <FieldLabel field="providerType" errors={fieldErrors}>{t("providerType")}</FieldLabel>
        <div className="flex flex-wrap gap-2">
          {STANDARD_PROVIDER_TYPES.map((v) => (
            <button type="button" key={v} onClick={() => pickType(v)} aria-pressed={form.providerType === v} className={ui.pill(form.providerType === v)}>
              {t(`providerType_${v}`)}
            </button>
          ))}
        </div>
        <AccountBasicsLine onLoad={(b) => setPersonName(b.fullName ?? "")} />
        {business && (
          <>
            <FieldLabel field="fullName" errors={fieldErrors}>{t(form.providerType === "organization" ? "organizationName" : "companyName")}</FieldLabel>
            <input dir="auto" maxLength={80} className={ui.input} value={form.fullName} onChange={(e) => update("fullName", e.target.value)} />
            <p className="-mt-1 text-xs text-muted">{t("logoHint")}</p>
          </>
        )}
        {licensed &&
          (initialProfile ? (
            <IdDocumentField profileId={initialProfile.id} onStatus={setLicenseStatus} error={licenseMissing && !licenseStatus} license />
          ) : (
            <p className="text-sm text-muted">{t("licenseLater")}</p>
          ))}
        <LocationPicker
          governorateId={form.locationId}
          detail={form.locationDetail}
          districtId={form.districtId}
          areaId={form.areaId}
          onArea={(districtId, areaId) => setForm((f) => ({ ...f, districtId, areaId }))}
          onGovernorate={(id) => update("locationId", id)}
          onDetail={(v) => update("locationDetail", v)}
          errors={fieldErrors}
        />
        <DistrictCoverage
          value={form.coverDistrictIds}
          onChange={(ids) => setForm((f) => ({ ...f, coverDistrictIds: ids }))}
          homeDistrictId={form.districtId}
          homeGovernorateId={form.locationId}
        />
      </div>

      <div className="flex flex-col gap-3">
        <SectionHeading>{t("whatTitle")}</SectionHeading>
        <FieldLabel field="subcategories" errors={fieldErrors}>{t("subcategories")}</FieldLabel>
        <div className="flex flex-wrap gap-2">
          {shown.map((code) => (
            <button type="button" key={code} onClick={() => toggleSub(code)} aria-pressed={form.subcategories.includes(code)} className={ui.pill(form.subcategories.includes(code))}>
              {tSub(code)}
            </button>
          ))}
        </div>
        <SuggestSpecialization categorySlug={categorySlug} />

        <FieldLabel field="yearsExperience" errors={fieldErrors}>{t("yearsExperience")}</FieldLabel>
        <input type="number" inputMode="numeric" min={0} max={70} step={1} className={ui.input} value={form.yearsExperience} onChange={(e) => update("yearsExperience", e.target.value)} />

        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={form.worksRemotely} onChange={(e) => update("worksRemotely", e.target.checked)} className="accent-primary" />
          {t("worksRemotely")}
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={form.takesUrgentJobs} onChange={(e) => update("takesUrgentJobs", e.target.checked)} className="accent-primary" />
          {t("takesUrgentJobs")}
        </label>
      </div>

      <div className="flex flex-col gap-3">
        <SectionHeading>{t("aboutTitle")}</SectionHeading>
        <FieldLabel field="shortIntro" errors={fieldErrors} optional>{t(business ? "aboutBusiness" : "aboutYou")}</FieldLabel>
        <textarea dir="auto" className={ui.input} rows={5} maxLength={1000} placeholder={t("aboutPlaceholder")} value={form.shortIntro} onChange={(e) => update("shortIntro", e.target.value)} />
        <RateField units={CATEGORY_RATE_UNITS.standard!} value={form.rate} onChange={(v) => update("rate", v)} errors={fieldErrors} notePlaceholder={t("rateNotePlaceholder")} />
        <p className="text-xs text-muted">{t("photosHint")}</p>
      </div>
    </EditShell>
  );
}
