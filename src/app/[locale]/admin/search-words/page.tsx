"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import AdminPageHeader from "@/components/admin/admin-page-header";
import { getJson, request } from "@/lib/request";
import { ui } from "@/lib/ui";

type Row = { id: string; slug: string; name_en: string; name_ar: string; status: string; search_keywords: string[] };

/**
 * The words each category is found by, in any language: "ناني" or
 * "babysitter" finds Nanny whatever language the app is in. Saved per
 * category; search picks them up within a minute.
 */
export default function AdminSearchWordsPage() {
  const t = useTranslations("AdminSearchWords");
  const [rows, setRows] = useState<Row[] | null>(null);

  useEffect(() => {
    getJson<{ categories: Row[] }>("/api/admin/search-words").then((body) => setRows(body?.categories ?? []));
  }, []);

  return (
    <>
      <AdminPageHeader title={t("title")} description={t("description")} />
      {!rows && <p className="text-sm text-muted">{t("loading")}</p>}
      <div className="flex flex-col gap-3">
        {rows?.map((r) => (
          <CategoryWords key={r.id} row={r} />
        ))}
      </div>
    </>
  );
}

function CategoryWords({ row }: { row: Row }) {
  const t = useTranslations("AdminSearchWords");
  const [words, setWords] = useState(row.search_keywords);
  const [draft, setDraft] = useState("");
  const [state, setState] = useState<"idle" | "saving" | "saved" | "failed">("idle");

  async function save(next: string[]) {
    setWords(next);
    setState("saving");
    const res = await request("/api/admin/search-words", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: row.id, keywords: next }) });
    const body = res?.ok ? await res.json() : null;
    if (body?.keywords) setWords(body.keywords);
    setState(body ? "saved" : "failed");
  }

  function add(e: React.FormEvent) {
    e.preventDefault();
    // Several at once, separated by commas (Arabic or Latin).
    const added = draft.split(/[,،\n]/).map((w) => w.trim()).filter(Boolean);
    if (!added.length) return;
    setDraft("");
    save([...words, ...added]);
  }

  return (
    <div className={ui.card + " flex flex-col gap-3 p-4"}>
      <div className="flex items-baseline justify-between gap-3">
        <p className="font-semibold">
          {row.name_en} · <span dir="rtl" lang="ar">{row.name_ar}</span>
        </p>
        <span className="text-xs text-muted">{state === "saving" ? t("saving") : state === "saved" ? t("saved") : state === "failed" ? t("failed") : ""}</span>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {words.length === 0 && <span className="text-xs text-muted">{t("none")}</span>}
        {words.map((w) => (
          <span key={w} dir="auto" className="inline-flex items-center gap-1 rounded-full bg-surface-sunken px-2.5 py-1 text-sm">
            {w}
            <button type="button" aria-label={t("remove", { word: w })} onClick={() => save(words.filter((x) => x !== w))} className="text-muted hover:text-danger">
              ×
            </button>
          </span>
        ))}
      </div>
      <form onSubmit={add} className="flex gap-2">
        <input className={ui.input + " min-w-0 flex-1"} dir="auto" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={t("placeholder")} />
        <button type="submit" disabled={!draft.trim()} className={ui.buttonSecondary + " shrink-0"}>
          {t("add")}
        </button>
      </form>
    </div>
  );
}
