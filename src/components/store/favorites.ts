"use client";

import { useCallback, useSyncExternalStore } from "react";

// Store favorites (the ❤️ on a product) live on the phone, like the cart:
// visitors can keep them too, no account needed.

const KEY = "ouiknow-store-favorites";
const EVENT = "ouiknow-store-favorites";
const MAX = 200;

function read(): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(raw) ? raw.filter((id) => typeof id === "string").slice(0, MAX) : [];
  } catch {
    return [];
  }
}

let cached: { raw: string | null; ids: string[] } = { raw: null, ids: [] };
function snapshot(): string[] {
  const raw = typeof localStorage === "undefined" ? null : localStorage.getItem(KEY);
  if (raw !== cached.raw) cached = { raw, ids: read() };
  return cached.ids;
}
const EMPTY: string[] = [];

function subscribe(onChange: () => void) {
  window.addEventListener(EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

export function useFavorites() {
  const ids = useSyncExternalStore(subscribe, snapshot, () => EMPTY);
  const toggle = useCallback((id: string) => {
    const current = read();
    const next = current.includes(id) ? current.filter((x) => x !== id) : [id, ...current].slice(0, MAX);
    localStorage.setItem(KEY, JSON.stringify(next));
    window.dispatchEvent(new Event(EVENT));
  }, []);
  const has = useCallback((id: string) => ids.includes(id), [ids]);
  return { ids, has, toggle };
}
