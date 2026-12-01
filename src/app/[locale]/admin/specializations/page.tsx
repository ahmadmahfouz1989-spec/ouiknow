"use client";

import { useCallback, useEffect, useState } from "react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { ui } from "@/lib/ui";
import AdminPageHeader from "@/components/admin/admin-page-header";
import { getJson, request } from "@/lib/request";

type Sub = { id: string; category_id: string; slug: string; name_en: string; name_ar: string; status: string; sort_order: number };
type Category = { id: string; slug: string; name_en: string; name_ar: string; status: string; subcategories: Sub[] };
type Req = {
  id: string;
  name: string;
  note: string | null;
  status: string;
  createdAt: string;
  reviewedAt: string | null;
  categoryId: string;
  requester: string | null;
  addedAs: string | null;
};
type Data = { pending: Req[]; reviewed: Req[]; categories: Category[] };

const ARABIC = /[؀-ۿ]/;
const small = " px-4! py-1.5! text-sm";

/**
 * Admin → Specializations: providers' "can't find yours?" requests, and
 * each category's subcategories (add, rename, hide, reorder).
 */
export default function AdminSpecializationsPage() {
  const t = useTranslations("Admin");
  const locale = useLocale();
  const format = useFormatter();
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [categoryId, setCategoryId] = useState<string>("");

  const load = useCallback(() => {
    getJson<Data>("/api/admin/specializations").then((r) => {
      if (!r) return;
      setData(r);
      setCategoryId((id) => id || r.categories.find((c) => c.slug === "maintenance")?.id || r.categories[0]?.id || "");
    });
  }, []);
  useEffect(load, [load]);

  async function call(key: string, url: string, method: "POST" | "PATCH", body: unknown) {
    setBusy(key);
    setError(null);
    const res = await request(url, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    setBusy(null);
    if (!res?.ok) {
      const msg = await res?.json().then((b: { error?: string }) => b.error).catch(() => null);
      setError(msg || t("specError"));
      return false;
    }
    load();
    return true;
  }

  const categoryName = (id: string) => {
    const c = data?.categories.find((x) => x.id === id);
    return c ? (locale === "ar" ? c.name_ar : c.name_en) : "";
  };
  const subName = (s: Sub) => (locale === "ar" ? s.name_ar : s.name_en);
  const when = (iso: string) => format.dateTime(new Date(iso), { dateStyle: "medium" });
  const category = data?.categories.find((c) => c.id === categoryId);

  return (
    <>
      <AdminPageHeader title={t("specTitle")} description={t("specDescription")} />
      {error && <p className="mb-4 text-sm text-danger">{error}</p>}

      <h2 className="mb-3 font-display text-lg font-semibold">{t("specWaiting", { count: data?.pending.length ?? 0 })}</h2>
      {data && data.pending.length === 0 && <p className="mb-8 text-sm text-muted">{t("specNoneWaiting")}</p>}
      <ul className="mb-10 flex flex-col gap-3">
        {data?.pending.map((r) => (
          <RequestCard
            key={r.id}
            r={r}
            categoryName={categoryName(r.categoryId)}
            existing={data.categories.find((c) => c.id === r.categoryId)?.subcategories ?? []}
            subName={subName}
            when={when}
            busy={busy === r.id}
            onApprove={(nameEn, nameAr) => call(r.id, `/api/admin/specializations/requests/${r.id}`, "PATCH", { action: "approve", nameEn, nameAr })}
            onLink={(subcategoryId) => call(r.id, `/api/admin/specializations/requests/${r.id}`, "PATCH", { action: "link", subcategoryId })}
            onReject={() => call(r.id, `/api/admin/specializations/requests/${r.id}`, "PATCH", { action: "reject" })}
          />
        ))}
      </ul>

      <h2 className="mb-3 font-display text-lg font-semibold">{t("specListTitle")}</h2>
      {data && (
        <div className={ui.card + " mb-10 flex flex-col gap-4 p-5"}>
          <label className="flex flex-col gap-1.5">
            <span className={ui.label}>{t("specCategory")}</span>
            <select className={ui.input} value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
              {data.categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {(locale === "ar" ? c.name_ar : c.name_en) + ` (${c.subcategories.length})`}
                </option>
              ))}
            </select>
          </label>
          {category && category.subcategories.length === 0 && <p className="text-sm text-muted">{t("specNoSubs")}</p>}
          <ul className="flex flex-col divide-y divide-border">
            {category?.subcategories.map((s, i, list) => (
              <SubRow
                key={s.id}
                s={s}
                busy={busy === s.id}
                onSave={(nameEn, nameAr) => call(s.id, `/api/admin/specializations/subcategories/${s.id}`, "PATCH", { nameEn, nameAr })}
                onToggle={() => call(s.id, `/api/admin/specializations/subcategories/${s.id}`, "PATCH", { status: s.status === "live" ? "hidden" : "live" })}
                onMove={
                  // Swap places with the neighbour (orders are spaced by 10, so a swap never collides).
                  async (dir) => {
                    const other = list[i + dir];
                    if (!other) return;
                    const a = s.sort_order === other.sort_order ? s.sort_order + dir : other.sort_order;
                    await call(s.id, `/api/admin/specializations/subcategories/${s.id}`, "PATCH", { sortOrder: Math.max(0, a) });
                    await call(s.id, `/api/admin/specializations/subcategories/${other.id}`, "PATCH", { sortOrder: Math.max(0, s.sort_order) });
                  }
                }
                first={i === 0}
                last={i === list.length - 1}
              />
            ))}
          </ul>
          {category && <AddSub busy={busy === "add"} onAdd={(nameEn, nameAr) => call("add", "/api/admin/specializations/subcategories", "POST", { categoryId: category.id, nameEn, nameAr })} />}
        </div>
      )}

      {data && data.reviewed.length > 0 && (
        <>
          <h2 className="mb-3 font-display text-lg font-semibold">{t("specReviewed")}</h2>
          <ul className="flex flex-col gap-2 text-sm">
            {data.reviewed.map((r) => (
              <li key={r.id} className="flex flex-wrap gap-x-2 text-muted">
                <span className="font-medium text-ink" dir="auto">{r.name}</span>
                <span>· {categoryName(r.categoryId)}</span>
                <span>· {r.requester ?? "—"}</span>
                <span>· {r.status === "approved" ? t("specApprovedAs", { name: r.addedAs ?? r.name }) : t("specRejected")}</span>
                {r.reviewedAt && <span>· {when(r.reviewedAt)}</span>}
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}

function RequestCard({
  r,
  categoryName,
  existing,
  subName,
  when,
  busy,
  onApprove,
  onLink,
  onReject,
}: {
  r: Req;
  categoryName: string;
  existing: Sub[];
  subName: (s: Sub) => string;
  when: (iso: string) => string;
  busy: boolean;
  onApprove: (nameEn: string, nameAr: string) => void;
  onLink: (subcategoryId: string) => void;
  onReject: () => void;
}) {
  const t = useTranslations("Admin");
  const arabic = ARABIC.test(r.name);
  const [nameEn, setNameEn] = useState(arabic ? "" : r.name);
  const [nameAr, setNameAr] = useState(arabic ? r.name : "");
  const [linkTo, setLinkTo] = useState("");
  return (
    <li className={ui.card + " flex flex-col gap-3 p-4"}>
      <div>
        <p className="text-lg font-semibold text-ink" dir="auto">{r.name}</p>
        <p className="text-sm text-muted">
          {categoryName} · {r.requester ?? "—"} · {when(r.createdAt)}
        </p>
        {r.note && <p className="mt-1 text-sm" dir="auto">{r.note}</p>}
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="flex flex-col gap-1">
          <span className={ui.label}>{t("specNameEn")}</span>
          <input dir="ltr" maxLength={60} className={ui.input} value={nameEn} onChange={(e) => setNameEn(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1">
          <span className={ui.label}>{t("specNameAr")}</span>
          <input dir="rtl" maxLength={60} className={ui.input} value={nameAr} onChange={(e) => setNameAr(e.target.value)} />
        </label>
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={busy || nameEn.trim().length < 2 || nameAr.trim().length < 2} onClick={() => onApprove(nameEn.trim(), nameAr.trim())} className={ui.buttonPrimary + small}>
          {t("specApprove", { category: categoryName })}
        </button>
        <button type="button" disabled={busy} onClick={onReject} className="rounded-full px-4 py-1.5 text-sm font-medium text-danger hover:bg-danger/10 disabled:opacity-50">
          {t("specReject")}
        </button>
      </div>
      {existing.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
          <span className="text-sm text-muted">{t("specOrSame")}</span>
          <select className={ui.input + " w-auto! py-1.5! text-sm"} value={linkTo} onChange={(e) => setLinkTo(e.target.value)}>
            <option value="">—</option>
            {existing.map((s) => (
              <option key={s.id} value={s.id}>
                {subName(s)}
              </option>
            ))}
          </select>
          <button type="button" disabled={busy || !linkTo} onClick={() => onLink(linkTo)} className={ui.buttonSecondary + small}>
            {t("specLink")}
          </button>
        </div>
      )}
    </li>
  );
}

function SubRow({
  s,
  busy,
  onSave,
  onToggle,
  onMove,
  first,
  last,
}: {
  s: Sub;
  busy: boolean;
  onSave: (nameEn: string, nameAr: string) => Promise<boolean>;
  onToggle: () => void;
  onMove: (dir: -1 | 1) => void;
  first: boolean;
  last: boolean;
}) {
  const t = useTranslations("Admin");
  const [editing, setEditing] = useState(false);
  const [nameEn, setNameEn] = useState(s.name_en);
  const [nameAr, setNameAr] = useState(s.name_ar);
  const hidden = s.status === "hidden";
  if (editing) {
    return (
      <li className="flex flex-col gap-2 py-3">
        <div className="grid gap-2 sm:grid-cols-2">
          <input dir="ltr" maxLength={60} className={ui.input} value={nameEn} onChange={(e) => setNameEn(e.target.value)} aria-label={t("specNameEn")} />
          <input dir="rtl" maxLength={60} className={ui.input} value={nameAr} onChange={(e) => setNameAr(e.target.value)} aria-label={t("specNameAr")} />
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            disabled={busy || nameEn.trim().length < 2 || nameAr.trim().length < 2}
            onClick={async () => (await onSave(nameEn.trim(), nameAr.trim())) && setEditing(false)}
            className={ui.buttonPrimary + small}
          >
            {t("specSave")}
          </button>
          <button type="button" onClick={() => setEditing(false)} className={ui.buttonSecondary + small}>
            {t("specCancel")}
          </button>
        </div>
      </li>
    );
  }
  return (
    <li className={"flex flex-wrap items-center gap-2 py-2.5" + (hidden ? " opacity-60" : "")}>
      <div className="min-w-0 flex-1">
        <p className="font-medium text-ink">
          {s.name_en} <span className="text-muted">·</span> <span dir="rtl">{s.name_ar}</span>
        </p>
        <p className="text-xs text-muted">
          {s.slug}
          {hidden && ` · ${t("specHidden")}`}
        </p>
      </div>
      <button type="button" disabled={busy || first} onClick={() => onMove(-1)} className="rounded-full px-2 py-1 text-muted hover:bg-surface-sunken disabled:opacity-30" aria-label={t("specUp")}>
        ↑
      </button>
      <button type="button" disabled={busy || last} onClick={() => onMove(1)} className="rounded-full px-2 py-1 text-muted hover:bg-surface-sunken disabled:opacity-30" aria-label={t("specDown")}>
        ↓
      </button>
      <button type="button" onClick={() => setEditing(true)} className={ui.buttonSecondary + small}>
        {t("specRename")}
      </button>
      <button type="button" disabled={busy} onClick={onToggle} className={ui.buttonSecondary + small}>
        {hidden ? t("specShow") : t("specHide")}
      </button>
    </li>
  );
}

function AddSub({ busy, onAdd }: { busy: boolean; onAdd: (nameEn: string, nameAr: string) => Promise<boolean> }) {
  const t = useTranslations("Admin");
  const [nameEn, setNameEn] = useState("");
  const [nameAr, setNameAr] = useState("");
  return (
    <form
      className="flex flex-col gap-2 border-t border-border pt-4"
      onSubmit={async (e) => {
        e.preventDefault();
        if (await onAdd(nameEn.trim(), nameAr.trim())) {
          setNameEn("");
          setNameAr("");
        }
      }}
    >
      <span className={ui.label}>{t("specAddTitle")}</span>
      <div className="grid gap-2 sm:grid-cols-2">
        <input dir="ltr" maxLength={60} className={ui.input} value={nameEn} onChange={(e) => setNameEn(e.target.value)} placeholder={t("specNameEn")} />
        <input dir="rtl" maxLength={60} className={ui.input} value={nameAr} onChange={(e) => setNameAr(e.target.value)} placeholder={t("specNameAr")} />
      </div>
      <button type="submit" disabled={busy || nameEn.trim().length < 2 || nameAr.trim().length < 2} className={ui.buttonPrimary + " self-start" + small}>
        {t("specAdd")}
      </button>
    </form>
  );
}
