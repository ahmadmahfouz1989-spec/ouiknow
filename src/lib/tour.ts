import { track } from "@/lib/track";

/**
 * The guided tour (interactive user guide v1): a customer's first Delivery
 * request, on the real screens. Each hint points at an element marked
 * `data-tour="<target>"`. A step's first target is its anchor: when the
 * anchor isn't on screen but a later step's is, the person has moved on
 * (tapped Delivery, went to the next part of the form), so the tour does too.
 */

export type TourHint = {
  /** data-tour value of the element to spotlight. */
  target: string;
  /** Text keys under Tour.hints.<key>. */
  key: string;
  /** The person has to do it themselves (tap the button): the hint steps aside until they have. */
  action?: boolean;
  place?: "below" | "above";
};

export type TourStep = { path: RegExp; hints: TourHint[] };

export const TOUR_STEPS: TourStep[] = [
  // 1. Find Delivery: on the welcome screen's services, or Home's top card.
  { path: /^\/(welcome|feed)(\/|$)/, hints: [{ target: "delivery", key: "delivery", action: true }] },
  // 2-4. The order form's own three parts: what, where, then send. The
  // pickup and drop-off hints sit above their heading, clear of the search box.
  { path: /^\/orders\/new/, hints: [{ target: "what", key: "what" }, { target: "form-next", key: "formNext", action: true, place: "above" }] },
  {
    path: /^\/orders\/new/,
    hints: [{ target: "pickup", key: "pickup", place: "above" }, { target: "dropoff", key: "dropoff", place: "above" }, { target: "form-next", key: "formNext", action: true, place: "above" }],
  },
  { path: /^\/orders\/new/, hints: [{ target: "send", key: "send", action: true, place: "above" }] },
  // 5. The order page: how offers arrive, and where help is.
  { path: /^\/orders\/[0-9a-f-]{36}/, hints: [{ target: "help", key: "done" }] },
];

export type TourState = { status: "active" | "done" | "skipped"; step: number; hint: number; waiting: boolean; replay: boolean };

const KEY = "ok_tour_v1";
export const TOUR_EVENT = "ok-tour-change";

export function readTour(): TourState | null {
  try {
    const raw = window.localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as TourState) : null;
  } catch {
    return null;
  }
}

export function writeTour(state: TourState) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(state));
  } catch {}
  window.dispatchEvent(new Event(TOUR_EVENT));
}

/** Starts the tour: automatically once (first "I'm looking for a service"), or again from Help. */
export function startTour({ replay }: { replay: boolean }) {
  if (!replay && readTour()) return; // shown once: finished, skipped, or already under way
  writeTour({ status: "active", step: 0, hint: 0, waiting: false, replay });
  track("tutorial_started", { replay });
}
