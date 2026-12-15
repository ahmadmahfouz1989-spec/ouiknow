import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { routing } from "@/i18n/routing";
import type { Database } from "./database.types";
import { sessionUser } from "./session-user";
import { APP_USER_AGENT_MARKER } from "@/lib/app-user-agent";
import { trafficSource } from "@/lib/traffic-source";

// /search, /browse/<service> and the /categories hub are open to visitors
// (approved providers only, served from safe fields); a service's own
// pages under /categories/<slug>/ still need an account.
const PROTECTED_PREFIXES = ["/categories/", "/dashboard", "/onboarding", "/matches", "/feed", "/messages", "/profile", "/saved", "/settings", "/requests", "/welcome", "/notifications", "/announcements", "/verify-phone", "/featured", "/admin"];

// An admin account has no marketplace profiles -- the user-facing app
// (categories, matches, messages, saved, ...) has nothing for it and only
// half-works. Every protected page outside /admin sends an admin into the
// admin area instead, in this one place rather than per page. The feed has
// a real moderation counterpart, so a feed deep link keeps its target.
function adminDestination(rest: string, search: string): string {
  return rest.startsWith("/feed") ? `/admin/feed${search}` : "/admin";
}

// Where a visitor first came from (an ad, a shared link), kept until they
// make an account -- see touch_last_seen.
const SOURCE_COOKIE = "ok_src";
// The day "last seen" was last written, so it's written once a day at most.
const SEEN_COOKIE = "ok_seen";

function landingSource(request: NextRequest, rest: string): string | null {
  return trafficSource({ params: request.nextUrl.searchParams, path: rest, userAgent: request.headers.get("user-agent"), referrer: request.headers.get("referer") });
}

/** Records that this person used the app today (and, once, where they came from). */
async function noteSeen(
  supabase: ReturnType<typeof createServerClient<Database>>,
  request: NextRequest,
  response: NextResponse,
) {
  const today = new Date().toISOString().slice(0, 10);
  if (request.cookies.get(SEEN_COOKIE)?.value === today) return;
  const platform = (request.headers.get("user-agent") ?? "").includes(APP_USER_AGENT_MARKER) ? "app" : "web";
  const { error } = await supabase.rpc("touch_last_seen", {
    p_platform: platform,
    p_source: request.cookies.get(SOURCE_COOKIE)?.value,
  });
  if (error) return; // try again on the next page
  response.cookies.set(SEEN_COOKIE, today, { maxAge: 2 * 86_400, path: "/", sameSite: "lax", httpOnly: true, secure: true });
}

// Short links for ads and posts (oui-know.com/delivery): straight to that
// service's riders, open to visitors, keeping the ad's tags (?utm_source=...).
const SHORT_LINKS: Record<string, string> = {
  "/delivery": "/browse/errands",
  "/errands": "/browse/errands",
};

function splitLocale(pathname: string): { locale: string; rest: string } {
  const segments = pathname.split("/");
  const maybeLocale = segments[1];
  if ((routing.locales as readonly string[]).includes(maybeLocale)) {
    return { locale: maybeLocale, rest: "/" + segments.slice(2).join("/") };
  }
  return { locale: routing.defaultLocale, rest: pathname };
}

export async function updateSession(request: NextRequest, response: NextResponse) {
  const supabase = createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          for (const { name, value } of cookiesToSet) {
            request.cookies.set(name, value);
          }
          for (const { name, value, options } of cookiesToSet) {
            response.cookies.set(name, value, options);
          }
        },
      },
    },
  );

  // Checked against the signing key here, not by a trip to the auth server.
  const user = await sessionUser(supabase);

  const { locale, rest } = splitLocale(request.nextUrl.pathname);
  const short = SHORT_LINKS[rest.replace(/\/$/, "")];
  if (short) {
    const target = new URL(`/${locale}${short}${request.nextUrl.search}`, request.url);
    response = NextResponse.redirect(target);
  }
  if (!user && !request.cookies.has(SOURCE_COOKIE)) {
    const source = landingSource(request, rest);
    if (source) response.cookies.set(SOURCE_COOKIE, source, { maxAge: 30 * 86_400, path: "/", sameSite: "lax", httpOnly: true, secure: true });
  }
  if (short) return response;
  const isProtected = PROTECTED_PREFIXES.some((p) => rest.startsWith(p));

  // The app opens like an app: Home, or for someone without an account the
  // services and the people offering them (open to visitors) -- never the
  // marketing page, and decided here so nothing else flashes first. Signing
  // up comes when they act: message, save, request.
  if (rest === "/" && (request.headers.get("user-agent") ?? "").includes(APP_USER_AGENT_MARKER)) {
    return NextResponse.redirect(new URL(`/${locale}/${user ? "feed" : "categories"}`, request.url));
  }

  if (isProtected && !user) {
    const redirectUrl = new URL(`/${locale}/login`, request.url);
    // Query included -- deep links like /feed?post=...&reply=... are the
    // destination, not just their pathname.
    redirectUrl.searchParams.set("next", request.nextUrl.pathname + request.nextUrl.search);
    return NextResponse.redirect(redirectUrl);
  }

  if (isProtected && user) {
    const { data: profile } = await supabase.from("users").select("role, status").eq("id", user.id).single();
    if (profile?.status === "suspended") {
      await supabase.auth.signOut();
      const redirectUrl = new URL(`/${locale}/login`, request.url);
      redirectUrl.searchParams.set("error", "account_suspended");
      return NextResponse.redirect(redirectUrl);
    }
    if (profile?.role === "admin" && !rest.startsWith("/admin")) {
      return NextResponse.redirect(new URL(`/${locale}${adminDestination(rest, request.nextUrl.search)}`, request.url));
    }
  }

  if (user) await noteSeen(supabase, request, response);
  return response;
}
