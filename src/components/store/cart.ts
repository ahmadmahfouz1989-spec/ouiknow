"use client";

import { useCallback, useSyncExternalStore } from "react";

// The Store cart lives on the phone (localStorage) until the order is
// placed; every screen showing it stays in step through one event.

/** variantId: the color / size picked, for a product that comes in options. */
export type CartLine = { productId: string; variantId?: string | null; quantity: number };

const KEY = "ouiknow-store-cart";
const EVENT = "ouiknow-store-cart";
export const MAX_QUANTITY = 20;

const same = (l: CartLine, productId: string, variantId: string | null | undefined) => l.productId === productId && (l.variantId ?? null) === (variantId ?? null);

function read(): CartLine[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(raw)
      ? raw.filter((l) => typeof l?.productId === "string" && (l.variantId == null || typeof l.variantId === "string") && Number.isInteger(l?.quantity) && l.quantity > 0)
      : [];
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
  const setQuantity = useCallback((productId: string, quantity: number, variantId: string | null = null) => {
    const current = read();
    const q = Math.max(0, Math.min(MAX_QUANTITY, Math.floor(quantity)));
    const next = current.some((l) => same(l, productId, variantId))
      ? current.map((l) => (same(l, productId, variantId) ? { ...l, quantity: q } : l))
      : [...current, { productId, variantId, quantity: q }];
    write(next.filter((l) => l.quantity > 0));
  }, []);
  const add = useCallback(
    (productId: string, variantId: string | null = null, quantity = 1) => {
      const current = read().find((l) => same(l, productId, variantId))?.quantity ?? 0;
      setQuantity(productId, current + quantity, variantId);
    },
    [setQuantity],
  );
  /** How many of this product (and option) are in the cart. */
  const quantityOf = useCallback((productId: string, variantId: string | null = null) => lines.find((l) => same(l, productId, variantId))?.quantity ?? 0, [lines]);
  /** All of a product, whatever the option. */
  const totalOf = useCallback((productId: string) => lines.filter((l) => l.productId === productId).reduce((n, l) => n + l.quantity, 0), [lines]);
  const clear = useCallback(() => write([]), []);
  const count = lines.reduce((sum, l) => sum + l.quantity, 0);
  return { lines, count, add, setQuantity, quantityOf, totalOf, clear };
}
