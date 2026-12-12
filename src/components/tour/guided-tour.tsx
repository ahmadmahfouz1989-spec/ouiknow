"use client";

import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useLocale, useTranslations } from "next-intl";
import { usePathname } from "@/i18n/navigation";
import { readTour, TOUR_EVENT, TOUR_STEPS, writeTour, type TourState } from "@/lib/tour";
import { track } from "@/lib/track";

type Box = { top: number; left: number; width: number; height: number };

const PAD = 6;
const BUBBLE_W = 300;
const MARGIN = 12;

/** The first element marked with this target that is actually on screen (phone and desktop each have their own). */
function findTarget(target: string): HTMLElement | null {
  for (const el of document.querySelectorAll<HTMLElement>(`[data-tour="${target}"]`)) {
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) return el;
  }
  return null;
}

const anchorOf = (i: number) => TOUR_STEPS[i]?.hints[0]?.target;

/**
 * Draws the tour over the real screens: the rest dims, the one thing to
 * tap is circled, and a hint card sits beside it (mirrored in Arabic, as
 * the page itself is). Taps go straight through to the page, so people
 * really fill in the form. Mounted once in the app shell.
 */
export default function GuidedTour() {
  const t = useTranslations("Tour");
  const locale = useLocale();
  const pathname = usePathname();
  const [state, setState] = useState<TourState | null>(null);
  const [box, setBox] = useState<Box | null>(null);
  const [view, setView] = useState({ w: 0, h: 0 });

  useEffect(() => {
    // Opening the app again mid-tour brings back the hint it was on, even one
    // that had stepped aside for the person to tap.
    const saved = readTour();
    if (saved?.status === "active" && saved.waiting) writeTour({ ...saved, waiting: false });
    const sync = () => setState(readTour());
    sync();
    window.addEventListener(TOUR_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(TOUR_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  const active = state?.status === "active";

  // Home's cards stop turning on their own while the tour points at one.
  useEffect(() => {
    const root = document.documentElement;
    if (active) root.setAttribute("data-tour-active", "");
    else root.removeAttribute("data-tour-active");
    return () => root.removeAttribute("data-tour-active");
  }, [active]);

  const update = useCallback(
    (next: TourState) => {
      writeTour(next);
      setState(next);
    },
    [setState],
  );

  // Follow the page: find the current hint's target, or notice the person has moved on.
  useEffect(() => {
    if (!active || !state) return;
    let scrolledFor = "";
    const tick = () => {
      const here = (i: number) => TOUR_STEPS[i]?.path.test(pathname) && !!findTarget(anchorOf(i)!);
      // Moved on: the current step's anchor is gone and a later step's is here.
      if (!here(state.step)) {
        const later = TOUR_STEPS.findIndex((_, i) => i > state.step && here(i));
        if (later !== -1) {
          for (let s = state.step; s < later; s++) track("tutorial_step_completed", { step: s + 1 });
          update({ ...state, step: later, hint: 0, waiting: false });
          return;
        }
        setBox(null);
        return;
      }
      const hint = TOUR_STEPS[state.step].hints[state.hint];
      const el = state.waiting || !hint ? null : findTarget(hint.target);
      if (!el) return setBox(null);
      const id = `${state.step}.${state.hint}`;
      if (scrolledFor !== id) {
        scrolledFor = id;
        el.scrollIntoView({ block: "center", inline: "center", behavior: "smooth" });
      }
      const r = el.getBoundingClientRect();
      setView({ w: window.innerWidth, h: window.innerHeight });
      setBox((prev) =>
        prev && prev.top === r.top && prev.left === r.left && prev.width === r.width && prev.height === r.height
          ? prev
          : { top: r.top, left: r.left, width: r.width, height: r.height },
      );
    };
    tick();
    const timer = window.setInterval(tick, 250);
    return () => window.clearInterval(timer);
  }, [active, state, pathname, update]);

  if (!active || !state || !box) return null;

  const step = TOUR_STEPS[state.step];
  const hint = step.hints[state.hint];
  const last = state.step === TOUR_STEPS.length - 1;
  const lastHint = state.hint === step.hints.length - 1;

  function next() {
    if (!state) return;
    if (last) {
      track("tutorial_step_completed", { step: TOUR_STEPS.length });
      track("tutorial_completed", { replay: state.replay });
      update({ ...state, status: "done" });
    } else if (hint.action) {
      // They do this part themselves; the tour comes back when the next screen does.
      update({ ...state, waiting: true });
    } else if (!lastHint) {
      update({ ...state, hint: state.hint + 1 });
    } else {
      track("tutorial_step_completed", { step: state.step + 1 });
      update({ ...state, step: state.step + 1, hint: 0, waiting: false });
    }
  }

  function skip() {
    if (!state) return;
    track("tutorial_skipped", { step: state.step + 1 });
    update({ ...state, status: "skipped" });
  }

  // Where the card goes: below the target, or above when it wouldn't fit (or the hint asks).
  const rtl = locale === "ar";
  const width = Math.min(BUBBLE_W, view.w - MARGIN * 2);
  const spot = { top: box.top - PAD, left: box.left - PAD, width: box.width + PAD * 2, height: box.height + PAD * 2 };
  const roomBelow = view.h - (spot.top + spot.height);
  const above = hint.place === "above" ? spot.top > 220 || roomBelow < 220 : roomBelow < 220 && spot.top > roomBelow;
  const startEdge = rtl ? box.left + box.width - width : box.left;
  const left = Math.max(MARGIN, Math.min(startEdge, view.w - width - MARGIN));
  const arrowLeft = Math.max(18, Math.min(box.left + box.width / 2 - left - 7, width - 32));
  const vertical = above ? { bottom: view.h - spot.top + 14 } : { top: spot.top + spot.height + 14 };

  const steps = TOUR_STEPS.length;
  const button = last ? t("finish") : hint.action ? t("gotIt") : t("next");

  return createPortal(
    <div className="pointer-events-none fixed inset-0 z-[90]" aria-live="polite">
      {/* The dimmed screen with a hole round the target; taps pass through to the page. */}
      <div
        className="absolute rounded-2xl transition-all duration-300"
        style={{ ...spot, boxShadow: "0 0 0 4px #fff, 0 0 0 8px var(--color-primary), 0 0 0 200vmax rgba(20, 16, 12, 0.6)" }}
      />
      <div
        role="dialog"
        aria-label={t(`hints.${hint.key}.title`)}
        className="pointer-events-auto absolute flex flex-col gap-2 rounded-2xl bg-surface p-4 text-start shadow-2xl"
        style={{ left, width, ...vertical }}
      >
        <span aria-hidden className="absolute h-3.5 w-3.5 rotate-45 bg-surface" style={{ left: arrowLeft, ...(above ? { bottom: -7 } : { top: -7 }) }} />
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-bold text-primary">{t("stepOf", { step: state.step + 1, total: steps })}</span>
          <span aria-hidden className="flex gap-1">
            {TOUR_STEPS.map((_, i) => (
              <span key={i} className={`h-1.5 w-1.5 rounded-full ${i <= state.step ? "bg-primary" : "bg-border-strong"}`} />
            ))}
          </span>
        </div>
        <p className="font-display text-base font-bold leading-snug text-ink">{t(`hints.${hint.key}.title`)}</p>
        <p className="text-sm leading-relaxed text-muted">{t(`hints.${hint.key}.body`)}</p>
        <div className="mt-1 flex items-center justify-between gap-2">
          <button type="button" onClick={last ? next : skip} className="min-h-11 px-1 text-sm font-semibold text-muted hover:text-ink">
            {last ? t("close") : t("skip")}
          </button>
          <button type="button" onClick={next} className="min-h-11 rounded-full bg-primary px-5 text-sm font-bold text-on-primary transition hover:bg-primary-hover">
            {button}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
