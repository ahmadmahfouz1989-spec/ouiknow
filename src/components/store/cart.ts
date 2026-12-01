"use client";

import { useCallback, useSyncExternalStore } from "react";

// The Store cart lives on the phone (localStorage) until the order is
// placed; every screen showing it stays in step through one event.

export type CartLine = { productId: string; quantity: number };

const KEY = "ouiknow-store-cart";
const EVENT = "ouiknow-store-cart";
export const MAX_QUANTITY = 20;

function read(): CartLine[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(raw) ? raw.filter((l) => typeof l?.productId === "string" && Number.isInteger(l?.quantity) && l.quantity > 0) : [];
  } catch {
    return [];
  }
}

let cached: { raw: string | null; lines: CartLine[] } = { raw: null, lines: [] };
function snapshot(): CartLine[] {
  const raw = typeof localStorage === "undefined" ? null : localStorage.getItem(KEY);
  if (raw !== cached.raw) cached = { raw, lines: read() };
  return cached.lines;
}
const EMPTY: CartLine[] = [];

function subscribe(onChange: () => void) {
  const handler = () => onChange();
  window.addEventListener(EVENT, handler);
  window.addEventListener("storage", handler);
  return () => {
    window.removeEventListener(EVENT, handler);
    window.removeEventListener("storage", handler);
  };
}

function write(lines: CartLine[]) {
  localStorage.setItem(KEY, JSON.stringify(lines));
  window.dispatchEvent(new Event(EVENT));
}

export function useCart() {
  const lines = useSyncExternalStore(subscribe, snapshot, () => EMPTY);
  const setQuantity = useCallback((productId: string, quantity: number) => {
    const current = read();
    const q = Math.max(0, Math.min(MAX_QUANTITY, Math.floor(quantity)));
    const next = current.some((l) => l.productId === productId)
      ? current.map((l) => (l.productId === productId ? { ...l, quantity: q } : l))
      : [...current, { productId, quantity: q }];
    write(next.filter((l) => l.quantity > 0));
  }, []);
  const add = useCallback((productId: string, quantity = 1) => {
    const current = read().find((l) => l.productId === productId)?.quantity ?? 0;
    setQuantity(productId, current + quantity);
  }, [setQuantity]);
  const clear = useCallback(() => write([]), []);
  const count = lines.reduce((sum, l) => sum + l.quantity, 0);
  return { lines, count, add, setQuantity, clear };
}
