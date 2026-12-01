/**
 * Store prices, written the way ouiKnow writes prices everywhere: "$25",
 * "$7.50", in Western digits in both languages.
 */
export function usd(amount: number) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: amount % 1 === 0 ? 0 : 2, maximumFractionDigits: 2 }).format(amount);
}
