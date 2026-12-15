"use client";

import { useServerError } from "@/lib/use-server-error";
import { useState } from "react";
import VoiceNotePlayer from "./voice-note-player";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { PinIcon } from "@/components/nav-icons";
import { mapLinks, parseLocation, parseOrderCard } from "@/lib/chat-special";

export type ChatMessageData = {
  id: string;
  sender_id: string;
  body: string;
  audio_path: string | null;
  audio_duration_seconds: number | null;
  audioUrl?: string | null;
  image_path?: string | null;
  imageUrl?: string | null;
  created_at: string;
  /** Null until the other person has seen it. */
  read_at?: string | null;
  /** Null until it reached the other person's app or website. */
  delivered_at?: string | null;
  /** Shown the moment it's sent, before the server has it (a clock instead of ticks). */
  pending?: boolean;
};

/** One message bubble, optionally preceded by a day divider and followed by its time. */
export default function ChatMessage({
  message: m,
  own,
  dayLabel,
  time,
}: {
  message: ChatMessageData;
  own: boolean;
  dayLabel?: string;
  time?: string;
}) {
  const t = useTranslations("Matches");
  const [viewing, setViewing] = useState(false);
  const place = !m.audio_path && !m.image_path ? parseLocation(m.body) : null;
  const orderCard = !m.audio_path && !m.image_path && !place ? parseOrderCard(m.body) : null;

  return (
    <div className="flex flex-col">
      {dayLabel && (
        <p className="text-center text-[11px] font-medium text-muted my-3 first:mt-0">
          {dayLabel}
        </p>
      )}
      <div
        dir="auto"
        className={`max-w-[85%] sm:max-w-md rounded-2xl text-sm ${
          m.audio_path ? "p-2" : m.image_path || place || orderCard ? "p-1" : "px-3.5 py-2"
        } ${own ? "self-end bg-primary text-on-primary" : "self-start bg-surface-sunken text-ink"}`}
      >
        {m.image_path ? (
          m.imageUrl ? (
            <button type="button" onClick={() => setViewing(true)} aria-label={t("photoOpen")} className="block overflow-hidden rounded-xl">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={m.imageUrl} alt="" loading="lazy" className="max-h-72 w-auto max-w-full object-cover" />
            </button>
          ) : (
            <span className="block px-2.5 py-1.5 text-xs opacity-80">{t("photoLoading")}</span>
          )
        ) : m.audio_path ? (
          m.audioUrl ? (
            <VoiceNotePlayer src={m.audioUrl} durationSeconds={m.audio_duration_seconds} own={own} />
          ) : (
            <span className="text-xs opacity-80 px-1.5">{t("voiceNoteLoading")}</span>
          )
        ) : place ? (
          <LocationCard place={place} own={own} />
        ) : orderCard ? (
          <OrderCard orderId={orderCard.orderId} number={orderCard.number} own={own} />
        ) : (
          // Either language can appear in either UI -- let the text pick
          // its own direction so brackets and punctuation land right.
          <span dir="auto" className="whitespace-pre-wrap">{m.body}</span>
        )}
      </div>
      {viewing && m.imageUrl && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-[90] flex items-center justify-center bg-black/90 p-4 pt-[max(1rem,env(safe-area-inset-top))]" onClick={() => setViewing(false)}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={m.imageUrl} alt="" className="max-h-full max-w-full object-contain" />
          <button
            type="button"
            onClick={() => setViewing(false)}
            className="absolute end-4 top-[max(1rem,env(safe-area-inset-top))] rounded-full bg-white/15 px-4 py-2 text-sm font-medium text-white"
          >
            {t("photoClose")}
          </button>
        </div>
      )}
      {time && (
        <span className={`mt-0.5 inline-flex items-center gap-1 text-[11px] text-muted ${own ? "self-end" : "self-start"}`}>
          {time}
          {own && <Ticks message={m} />}
        </span>
      )}
    </div>
  );
}

/**
 * WhatsApp's ticks on your own message: one when it's sent, two grey once
 * it reached their app or website, two blue once they've read it.
 */
function Ticks({ message: m }: { message: ChatMessageData }) {
  const t = useTranslations("Matches");
  const state = m.read_at ? "read" : m.delivered_at ? "delivered" : "sent";
  if (m.pending) {
    return (
      <span role="img" aria-label={t("receipt_sending")} title={t("receipt_sending")} className="text-muted">
        <svg viewBox="0 0 12 12" className="h-[11px] w-[11px]" fill="none" aria-hidden>
          <circle cx="6" cy="6" r="4.8" stroke="currentColor" strokeWidth="1.3" />
          <path d="M6 3.4V6l1.7 1.1" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
        </svg>
      </span>
    );
  }
  return (
    <span role="img" aria-label={t(`receipt_${state}`)} title={t(`receipt_${state}`)} className={state === "read" ? "text-read-tick" : "text-muted"}>
      {state === "sent" ? (
        <svg viewBox="0 0 16 11" className="h-[11px] w-[14px]" fill="none" aria-hidden>
          <path d="M1.5 6l3.2 3.2L11 2.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      ) : (
        <svg viewBox="0 0 20 11" className="h-[11px] w-[18px]" fill="none" aria-hidden>
          <path d="M1.5 6l3.2 3.2L11 2.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M8.2 8.4l0.8 0.8L15.3 2.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )}
    </span>
  );
}

/** A shared position: a pin, and buttons to open it in a maps app. */
function LocationCard({ place, own }: { place: { lat: number; lng: number }; own: boolean }) {
  const t = useTranslations("Matches");
  const links = mapLinks(place);
  const chip = own ? "bg-white/15 text-on-primary hover:bg-white/25" : "bg-surface text-ink hover:bg-border";
  return (
    <div className="w-60 max-w-full p-2">
      <a href={links.google} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2.5">
        <span className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${own ? "bg-white/15" : "bg-primary/10 text-primary"}`}>
          <PinIcon className="h-5 w-5" />
        </span>
        <span className="min-w-0">
          <span className="block font-semibold">{t("locationCardTitle")}</span>
          <span className="block truncate text-xs opacity-80 tabular-nums" dir="ltr">
            {place.lat.toFixed(5)}, {place.lng.toFixed(5)}
          </span>
        </span>
      </a>
      <div className="mt-2 flex gap-1.5">
        {(
          [
            ["google", "Google Maps"],
            ["waze", "Waze"],
            ["apple", "Apple"],
          ] as const
        ).map(([key, label]) => (
          <a key={key} href={links[key]} target="_blank" rel="noopener noreferrer" className={`flex-1 rounded-lg px-2 py-1.5 text-center text-xs font-medium transition ${chip}`}>
            {label}
          </a>
        ))}
      </div>
    </div>
  );
}

/**
 * An order sent to one rider in the chat. The rider can open it to accept
 * (with their price and time, as for any request) or turn it down here.
 */
function OrderCard({ orderId, number, own }: { orderId: string; number: number; own: boolean }) {
  const t = useTranslations("Matches");
  const serverError = useServerError();
  const [state, setState] = useState<"idle" | "working" | "declined" | "error">("idle");
  const [error, setError] = useState<string | null>(null);

  async function decline() {
    setState("working");
    setError(null);
    const res = await fetch(`/api/errand-orders/${orderId}/decline`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }).catch(() => null);
    if (res?.ok) {
      setState("declined");
      return;
    }
    const body = await res?.json().catch(() => null);
    setError(serverError(body, t("orderCardError")));
    setState("error");
  }

  const button = "flex-1 rounded-lg px-3 py-2 text-center text-sm font-semibold transition";
  return (
    <div className="w-64 max-w-full p-2.5">
      <p className="text-xs font-medium uppercase opacity-80">{t("orderCardLabel", { number })}</p>
      <p className="mt-0.5 font-semibold">{own ? t("orderCardSent") : t("orderCardForYou")}</p>
      {own ? (
        <Link href={`/orders/${orderId}`} className="mt-2 block rounded-lg bg-white/15 px-3 py-2 text-center text-sm font-medium hover:bg-white/25">
          {t("orderCardView")}
        </Link>
      ) : state === "declined" ? (
        <p className="mt-2 text-sm opacity-80">{t("orderCardDeclined")}</p>
      ) : (
        <>
          <div className="mt-2 flex gap-2">
            <Link href={`/orders/${orderId}`} className={`${button} bg-primary text-on-primary hover:bg-primary-hover`}>
              {t("orderCardAccept")}
            </Link>
            <button type="button" onClick={decline} disabled={state === "working"} className={`${button} bg-surface text-ink hover:bg-border disabled:opacity-50`}>
              {t("orderCardReject")}
            </button>
          </div>
          {error && <p className="mt-1.5 text-xs text-danger">{error}</p>}
        </>
      )}
    </div>
  );
}
