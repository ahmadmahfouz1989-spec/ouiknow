/** Store prices: US dollars, as everywhere in ouiKnow. */
export function usd(amount: number, locale: string) {
  return new Intl.NumberFormat(locale === "ar" ? "ar-LB" : "en-US", { style: "currency", currency: "USD", maximumFractionDigits: amount % 1 === 0 ? 0 : 2 }).format(amount);
}
