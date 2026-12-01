"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { ui } from "@/lib/ui";
import { request } from "@/lib/request";

/**
 * "Can't find yours?" under a provider's list of specializations: they
 * name the missing one, admins add it (Admin → Specializations), and it
 * lands on their profile with a notification.
 */
export default function SuggestSpecialization({ categorySlug }: { categorySlug: string }) {
  const t = useTranslations("Specializations");
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error" | "limit">("idle");

  async function send() {
    if (name.trim().length < 2) return;
    setState("sending");
    const res = await request("/api/specialization-requests", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ categorySlug, name: name.trim() }),
    });
    setState(res?.ok ? "sent" : res?.status === 429 ? "limit" : "error");
    if (res?.ok) setName("");
  }

  if (state === "sent") return <p className="text-sm text-success">{t("sent")}</p>;
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="self-start text-sm font-medium text-primary underline-offset-2 hover:underline">
        {t("cantFind")}
      </button>
    );
  }
  return (
    <div className="flex flex-col gap-2 rounded-2xl border border-border p-3">
      <label className="flex flex-col gap-1">
        <span className={ui.label}>{t("whatIsIt")}</span>
        <input
          dir="auto"
          maxLength={80}
          className={ui.input}
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              void send();
            }
          }}
          placeholder={t("placeholder")}
        />
      </label>
      <p className="text-xs text-muted">{t("hint")}</p>
      {state === "error" && <p className="text-sm text-danger">{t("error")}</p>}
      {state === "limit" && <p className="text-sm text-danger">{t("limit")}</p>}
      <div className="flex gap-2">
        <button type="button" disabled={state === "sending" || name.trim().length < 2} onClick={send} className={ui.buttonPrimary + " px-4! py-1.5! text-sm"}>
          {state === "sending" ? t("sending") : t("send")}
        </button>
        <button type="button" onClick={() => setOpen(false)} className={ui.buttonSecondary + " px-4! py-1.5! text-sm"}>
          {t("cancel")}
        </button>
      </div>
    </div>
  );
}
