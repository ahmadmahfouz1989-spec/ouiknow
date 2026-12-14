"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import { initialFullName } from "@/lib/draft-profile";
import EditShell from "@/components/onboarding/edit-shell";
import AccountBasicsLine from "@/components/onboarding/account-basics-line";
import { useFormDraft } from "@/components/onboarding/use-form-draft";
import FieldLabel from "@/components/onboarding/field-label";
import SectionHeading from "@/components/onboarding/section-heading";
import LocationPicker from "@/components/onboarding/location-picker";
import BudgetField, { budgetPayload, budgetState, type BudgetState } from "@/components/onboarding/budget-field";
import { URGENCIES } from "@/lib/validation/maintenance";
import { standardSeekerSchema } from "@/lib/validation/standard";
import { CATEGORY_RATE_UNITS } from "@/lib/validation/rate";
import { fieldErrorsFor, requiredProgress, scrollToFirstError } from "@/lib/form-errors";
import { request } from "@/lib/request";
import { ui } from "@/lib/ui";

// One request form for every standard category: what's needed (from the
// category's subcategories), a description, where, whether it can be done
// online, how soon and a budget.

const BUDGET_UNITS = CATEGORY_RATE_UNITS.standard!;
type Urgency = (typeof URGENCIES)[number];

type FormState = {
  fullName: string;
  contactPhone: string;
  locationId: string | null;
  locationDetail: string;
  districtId: string | null;
  areaId: string | null;
  subcategories: string[];
  jobDescription: string;
  remoteOk: boolean;
  urgency: Urgency;
  budget: BudgetState;
};

const initialState: FormState = {
  fullName: "",
  contactPhone: "",
  locationId: null,
  locationDetail: "",
  districtId: null,
  areaId: null,
  subcategories: [],
  jobDescription: "",
  remoteOk: false,
  urgency: "this_week",
  budget: { unit: BUDGET_UNITS[0]!, maxUsd: "" },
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
    fullName: initialFullName(p),
    contactPhone: p.contact_phone ?? "",
    locationId: p.location_id,
    locationDetail: (a.locationDetail as string) ?? "",
    districtId: (a.districtId as string) ?? null,
    areaId: (a.areaId as string) ?? null,
    subcategories: (a.subcategories as string[]) ?? [],
    jobDescription: (a.jobDescription as string) ?? "",
    remoteOk: !!a.remoteOk,
    urgency: (a.urgency as Urgency) ?? "this_week",
    budget: budgetState(a.budget, BUDGET_UNITS),
  };
}

export default function StandardSeekerForm({
  categorySlug,
  initialProfile,
  onBack,
  subcategories = [],
}: {
  categorySlug: string;
  initialProfile: ExistingProfile | null;
  onBack?: () => void;
  subcategories?: string[];
}) {
  const t = useTranslations("StandardOnboarding");
  const tw = useTranslations("Wizard");
  const tUrgency = useTranslations("Urgency");
  const tSub = useTranslations(`Subcategories.${categorySlug}` as never) as unknown as (key: string) => string;
  const router = useRouter();
  const isEdit = !!initialProfile;
  const isRealEdit = isEdit && initialProfile!.status !== "draft";
  const [form, setForm] = useState(initialProfile ? stateFromExisting(initialProfile) : initialState);
  const draft = useFormDraft(`form-draft:${categorySlug}:seeker:${initialProfile?.id ?? "new"}`, form, setForm);
  const [photoUrl] = useState(initialProfile?.profile_photo_url ?? null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [showErrors, setShowErrors] = useState(false);

  function update<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  function toggleSub(code: string) {
    setForm((f) => ({ ...f, subcategories: f.subcategories.includes(code) ? f.subcategories.filter((c) => c !== code) : [...f.subcategories, code] }));
  }

  const payload = {
    categorySlug,
    role: "seeker" as const,
    fullName: form.fullName,
    contactPhone: form.contactPhone || undefined,
    locationId: form.locationId,
    locationDetail: form.locationDetail,
    districtId: form.districtId ?? undefined,
    areaId: form.areaId,
    subcategories: form.subcategories,
    jobDescription: form.jobDescription,
    remoteOk: form.remoteOk,
    urgency: form.urgency,
    budget: budgetPayload(form.budget),
  };
  const fieldErrors = showErrors ? fieldErrorsFor(standardSeekerSchema, payload) : {};
  const progress = requiredProgress(standardSeekerSchema, payload);

  async function handleSave() {
    setError(null);
    if (!standardSeekerSchema.safeParse(payload).success) {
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
      title={isRealEdit ? t("requestEditTitle") : t("requestTitle")}
      saveLabel={isRealEdit ? undefined : t("requestSubmit")}
      error={error ?? (Object.keys(fieldErrors).length > 0 ? tw("fixHighlighted") : null)}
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
        <SectionHeading>{t("needTitle")}</SectionHeading>
        <FieldLabel field="subcategories" errors={fieldErrors}>{t("needWhat")}</FieldLabel>
        <div className="flex flex-wrap gap-2">
          {shown.map((code) => (
            <button type="button" key={code} onClick={() => toggleSub(code)} aria-pressed={form.subcategories.includes(code)} className={ui.pill(form.subcategories.includes(code))}>
              {tSub(code)}
            </button>
          ))}
        </div>
        <FieldLabel field="jobDescription" errors={fieldErrors}>{t("jobDescription")}</FieldLabel>
        <textarea dir="auto" className={ui.input} rows={4} maxLength={1000} placeholder={t("jobDescriptionPlaceholder")} value={form.jobDescription} onChange={(e) => update("jobDescription", e.target.value)} />
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={form.remoteOk} onChange={(e) => update("remoteOk", e.target.checked)} className="accent-primary" />
          {t("remoteOk")}
        </label>
      </div>

      <div className="flex flex-col gap-3">
        <SectionHeading>{t("whereTitle")}</SectionHeading>
        <AccountBasicsLine />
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
      </div>

      <div className="flex flex-col gap-3">
        <SectionHeading>{t("whenTitle")}</SectionHeading>
        <FieldLabel field="urgency" errors={fieldErrors}>{t("urgency")}</FieldLabel>
        <div className="flex flex-wrap gap-2">
          {URGENCIES.map((u) => (
            <button type="button" key={u} onClick={() => update("urgency", u)} aria-pressed={form.urgency === u} className={ui.pill(form.urgency === u)}>
              {tUrgency(u)}
            </button>
          ))}
        </div>
        <BudgetField units={BUDGET_UNITS} value={form.budget} onChange={(v) => update("budget", v)} errors={fieldErrors} />
      </div>
    </EditShell>
  );
}
