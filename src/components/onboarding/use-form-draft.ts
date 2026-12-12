"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Keeps a profile form's answers on the phone as they're typed, so leaving
 * the page, losing the connection or the app closing doesn't lose them:
 * opening the form again brings them back (and says so). Saving or
 * cancelling clears it. Best-effort -- private browsing just means no draft.
 */
// Which top-level answers are filled in -- enough to tell, on the admin
// journey page, how far someone got before leaving a profile form.
function filledKeys(form: unknown): { filled: string[]; total: number } {
  if (!form || typeof form !== "object") return { filled: [], total: 0 };
  const entries = Object.entries(form as Record<string, unknown>);
  const filled = entries
    .filter(([, v]) => {
      if (typeof v === "string") return v.trim() !== "";
      if (Array.isArray(v)) return v.length > 0;
      if (typeof v === "number") return Number.isFinite(v);
      if (typeof v === "boolean") return v;
      if (v && typeof v === "object") return Object.keys(v).length > 0;
      return false;
    })
    .map(([k]) => k)
    .sort();
  return { filled, total: entries.length };
}

/**
 * Tells the server how far this form has got, a few seconds after typing
 * stops and only when that changed. Best-effort: a failure is ignored.
 */
function useProgressReport(key: string, form: unknown) {
  const last = useRef("");
  useEffect(() => {
    const { filled, total } = filledKeys(form);
    const signature = `${key}|${filled.join(",")}`;
    if (signature === last.current) return;
    const timer = window.setTimeout(() => {
      last.current = signature;
      void fetch("/api/journey/form-progress", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key, filled, total }),
        keepalive: true,
      }).catch(() => {});
    }, 4000);
    return () => window.clearTimeout(timer);
  }, [key, form]);
}

export function useFormDraft<T>(key: string, form: T, setForm: (value: T) => void) {
  const [restored, setRestored] = useState(false);
  const ready = useRef(false);
  const cleared = useRef(false);

  useEffect(() => {
    let saved: T | null = null;
    try {
      const raw = window.localStorage.getItem(key);
      saved = raw ? (JSON.parse(raw) as T) : null;
    } catch {}
    // As a callback, so the restore isn't a state update in the effect body.
    void Promise.resolve().then(() => {
      if (saved) {
        setForm(saved);
        setRestored(true);
      }
      ready.current = true;
    });
    // Once per form.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  useEffect(() => {
    if (!ready.current || cleared.current) return;
    try {
      window.localStorage.setItem(key, JSON.stringify(form));
    } catch {}
  }, [key, form]);

  // Opening the form counts as starting it: reported even before typing.
  useProgressReport(key, form);

  return {
    restored,
    clear() {
      cleared.current = true;
      try {
        window.localStorage.removeItem(key);
      } catch {}
    },
  };
}
