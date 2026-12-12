"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import { startTour } from "@/lib/tour";
import { track } from "@/lib/track";
import { SUPPORT_WHATSAPP } from "@/lib/support";

export function HelpIcon({ className }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={className}>
      <circle cx="12" cy="12" r="9" />
      <path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6V14" />
      <path d="M12 17.5h.01" />
    </svg>
  );
}

const QUESTIONS = ["offers", "track", "cancel"] as const;

/**
 * "How to use ouiKnow?": replays the guided tour, answers the first
 * questions people have about a delivery, and reaches us on WhatsApp.
 * `variant` is where it's opened from: the "?" in the top bar, or a row
 * in the menu (the menu passes its own row look and closes itself).
 */
export default function HelpButton({
  from,
  className,
  children,
  onOpen,
}: {
  from: "header" | "menu" | "sidebar";
  className?: string;
  children?: React.ReactNode;
  onOpen?: () => void;
}) {
  const t = useTranslations("Help");
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [answer, setAnswer] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  function show() {
    onOpen?.();
    setAnswer(null);
    setOpen(true);
    track("help_guide_opened", { from });
  }

  function replay() {
    setOpen(false);
    startTour({ replay: true });
    router.push("/feed");
  }

  return (
    <>
      <button
        type="button"
        onClick={show}
        data-tour={from === "menu" ? undefined : "help"}
        aria-label={children ? undefined : t("title")}
        className={className ?? "inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-ink transition hover:bg-surface-sunken"}
      >
        {children ?? <HelpIcon className="h-6 w-6" />}
      </button>
      {open &&
        createPortal(
        // On the page itself: the menu drawer (moved off screen when it closes) and the
        // blurred top bar would otherwise hold the sheet inside them.
        <div className="fixed inset-0 z-[95] flex items-end justify-center bg-ink/45 sm:items-center" onClick={() => setOpen(false)}>
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="help-title"
            className="w-full max-w-md rounded-t-3xl bg-surface px-5 pb-[calc(1.5rem+env(safe-area-inset-bottom))] pt-3 shadow-2xl sm:rounded-3xl sm:pb-6"
            onClick={(e) => e.stopPropagation()}
          >
            <span aria-hidden className="mx-auto mb-3 block h-1.5 w-10 rounded-full bg-border-strong sm:hidden" />
            <h2 id="help-title" className="font-display text-xl font-bold text-ink">
              {t("title")}
            </h2>
            <p className="mt-1 text-sm text-muted">{t("subtitle")}</p>
            <button
              type="button"
              onClick={replay}
              className="mt-4 flex min-h-12 w-full items-center justify-center rounded-full bg-primary px-5 font-semibold text-on-primary transition hover:bg-primary-hover"
            >
              {t("replay")}
            </button>
            <ul className="mt-3 divide-y divide-border">
              {QUESTIONS.map((q) => (
                <li key={q}>
                  <button
                    type="button"
                    aria-expanded={answer === q}
                    onClick={() => setAnswer(answer === q ? null : q)}
                    className="flex min-h-12 w-full items-center justify-between gap-3 py-2 text-start text-sm font-semibold text-ink"
                  >
                    {t(`q.${q}`)}
                    <span aria-hidden className={`text-muted transition ${answer === q ? "rotate-90" : "rtl:-scale-x-100"}`}>
                      ›
                    </span>
                  </button>
                  {answer === q && <p className="pb-3 text-sm leading-relaxed text-muted">{t(`a.${q}`)}</p>}
                </li>
              ))}
              <li>
                <a
                  href={`https://wa.me/${SUPPORT_WHATSAPP}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex min-h-12 w-full items-center justify-between gap-3 py-2 text-sm font-semibold text-ink"
                >
                  {t("whatsapp")}
                  <span aria-hidden className="text-muted rtl:-scale-x-100">
                    ›
                  </span>
                </a>
              </li>
            </ul>
          </div>
        </div>,
          document.body,
        )}
    </>
  );
}
