/**
 * Product events (the guided tour and the steps around it), saved by
 * /api/events with the signed-in person, or before sign-in with this
 * device's random id. Fire-and-forget: tracking never gets in the way.
 */

export const EVENT_NAMES = [
  "app_first_open",
  "language_selected",
  "role_selected",
  "tutorial_started",
  "tutorial_step_completed",
  "tutorial_skipped",
  "tutorial_completed",
  "registration_completed",
  "service_request_started",
  "service_request_submitted",
  "help_guide_opened",
] as const;
export type EventName = (typeof EVENT_NAMES)[number];

const ANON_KEY = "ok_anon_id";

function anonId(): string | null {
  try {
    let id = window.localStorage.getItem(ANON_KEY);
    if (!id) {
      id = crypto.randomUUID();
      window.localStorage.setItem(ANON_KEY, id);
    }
    return id;
  } catch {
    return null;
  }
}

export function track(name: EventName, props: Record<string, string | number | boolean> = {}) {
  if (typeof window === "undefined") return;
  try {
    const body = JSON.stringify({ name, props, anonId: anonId() });
    // keepalive: still sent when the tap that fired it navigates away.
    void fetch("/api/events", { method: "POST", headers: { "Content-Type": "application/json" }, body, keepalive: true }).catch(() => {});
  } catch {
    // never let tracking break the page
  }
}
