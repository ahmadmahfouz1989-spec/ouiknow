// Messages that a chat shows as a card rather than as text. They're stored
// as ordinary text, so older apps, push previews and emails still show
// something useful (a Maps link, an order link).

const LOCATION = /^📍 https:\/\/maps\.google\.com\/\?q=(-?\d{1,2}\.\d{1,6}),(-?\d{1,3}\.\d{1,6})$/;
const ORDER = /^🛵 #(\d+) \S*\/orders\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

/** A shared position: "📍 https://maps.google.com/?q=33.88412,35.50211". */
export function locationBody(lat: number, lng: number): string {
  return `📍 https://maps.google.com/?q=${lat.toFixed(5)},${lng.toFixed(5)}`;
}

export function parseLocation(body: string): { lat: number; lng: number } | null {
  const m = LOCATION.exec(body.trim());
  if (!m) return null;
  const lat = Number(m[1]);
  const lng = Number(m[2]);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { lat, lng };
}

/** An order sent to one rider in the chat: "🛵 #123 https://oui-know.com/orders/<id>". */
export function orderCardBody(origin: string, number: number, orderId: string): string {
  return `🛵 #${number} ${origin.replace(/\/$/, "")}/orders/${orderId}`;
}

export function parseOrderCard(body: string): { number: number; orderId: string } | null {
  const m = ORDER.exec(body.trim());
  return m ? { number: Number(m[1]), orderId: m[2].toLowerCase() } : null;
}

/** Links for a shared position. */
export function mapLinks(p: { lat: number; lng: number }) {
  const at = `${p.lat},${p.lng}`;
  return {
    google: `https://www.google.com/maps/search/?api=1&query=${at}`,
    waze: `https://waze.com/ul?ll=${at}&navigate=yes`,
    apple: `https://maps.apple.com/?ll=${at}&q=${encodeURIComponent("📍")}`,
  };
}
