/**
 * Where a visitor came from: an ad's tag (?utm_source=tiktok), an ad
 * network's click id, the app they opened the link in (TikTok and
 * Instagram open links in their own browser, and say so), or the site
 * that linked here. Lower-case, short; null when there's nothing to go on.
 */
export function trafficSource(input: { params: URLSearchParams; path?: string; userAgent?: string | null; referrer?: string | null }): string | null {
  const utm = input.params.get("utm_source")?.trim().toLowerCase();
  if (utm) return utm.slice(0, 60);
  if (input.params.has("ttclid")) return "tiktok";
  if (input.params.has("fbclid")) return "meta";
  if (input.params.has("gclid")) return "google";
  if (input.path?.startsWith("/r/")) return "referral";

  const ua = input.userAgent ?? "";
  if (/musical_ly|BytedanceWebview|TikTok/i.test(ua)) return "tiktok";
  if (/Instagram/i.test(ua)) return "instagram";
  if (/FBAN|FBAV|FB_IAB/i.test(ua)) return "facebook";
  if (/Snapchat/i.test(ua)) return "snapchat";

  let host = "";
  try {
    host = input.referrer ? new URL(input.referrer).hostname.replace(/^www\./, "") : "";
  } catch {
    host = "";
  }
  if (!host || host.endsWith("oui-know.com")) return null;
  if (/tiktok/.test(host)) return "tiktok";
  if (/instagram/.test(host)) return "instagram";
  if (/facebook|fb\.com|messenger/.test(host)) return "facebook";
  if (/whatsapp|wa\.me/.test(host)) return "whatsapp";
  if (/google\./.test(host)) return "google";
  return host.slice(0, 60);
}
