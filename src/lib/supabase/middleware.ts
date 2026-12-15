import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { routing } from "@/i18n/routing";
import type { Database } from "./database.types";
import { sessionUser } from "./session-user";
import { APP_USER_AGENT_MARKER } from "@/lib/app-user-agent";
import { trafficSource } from "@/lib/traffic-source";
import { REGION_COOKIE, REGION_INIT_COOKIE } from "@/lib/region";

// Everything asks for an account first, except: signing in and up, the
// legal and support pages, an invite link (it remembers the code, then
// asks), and the website's front page -- Google requires a public home page
// for "Continue with Google", and it only explains and leads to sign-up.
const OPEN_PATHS = ["/login", "/signup", "/recover", "/reset-password", "/terms", "/privacy", "/child-safety", "/support", "/r"];
const isOpenPath = (rest: string) => rest === "/" || OPEN_PATHS.some((p) => rest === p || rest.startsWith(p + "/"));

// Signed in but not yet past "What brings you here?": these still work, so
// the question (and what it leads to) can be answered.
const SETUP_PATHS = ["/welcome", "/settings", "/admin"];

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
  const isProtected = !isOpenPath(rest);
  const isApp = (request.headers.get("user-agent") ?? "").includes(APP_USER_AGENT_MARKER);

  // The app opens like an app: Home, or for someone without an account
  // sign-up -- never the marketing page, and decided here so nothing else
  // flashes first.
  if (rest === "/" && isApp) {
    return NextResponse.redirect(new URL(`/${locale}/${user ? "feed" : "signup"}`, request.url));
  }

  if (isProtected && !user) {
    // Signing up comes first; "Log in" is one tap away on that page.
    const redirectUrl = new URL(`/${locale}/signup`, request.url);
    // Query included -- deep links like /feed?post=...&reply=... are the
    // destination, not just their pathname. Home is where they'd go anyway.
    const next = request.nextUrl.pathname + request.nextUrl.search;
    if (rest !== "/feed") redirectUrl.searchParams.set("next", next);
    return NextResponse.redirect(redirectUrl);
  }

  if (isProtected && user) {
    const { data: profile } = await supabase.from("users").select("role, status, intent, area_id").eq("id", user.id).single();
    if (profile?.status === "suspended") {
      await supabase.auth.signOut();
      const redirectUrl = new URL(`/${locale}/login`, request.url);
      redirectUrl.searchParams.set("error", "account_suspended");
      return NextResponse.redirect(redirectUrl);
    }
    if (profile?.role === "admin" && !rest.startsWith("/admin")) {
      return NextResponse.redirect(new URL(`/${locale}${adminDestination(rest, request.nextUrl.search)}`, request.url));
    }
    // Not finished signing up (name, area) or not yet said what brings
    // them here: that screen first, then on to where they were going.
    if (profile && profile.role !== "admin" && !profile.intent && !SETUP_PATHS.some((p) => rest.startsWith(p))) {
      const redirectUrl = new URL(`/${locale}/welcome`, request.url);
      if (rest !== "/feed") redirectUrl.searchParams.set("next", request.nextUrl.pathname + request.nextUrl.search);
      return NextResponse.redirect(redirectUrl);
    }
    // Home opens on their own area, once per device (then it's theirs to change).
    if (profile?.area_id && !request.cookies.has(REGION_INIT_COOKIE)) {
      const cookie = { maxAge: 31_536_000, path: "/", sameSite: "lax" as const };
      if (!request.cookies.get(REGION_COOKIE)?.value) {
        response.cookies.set(REGION_COOKIE, profile.area_id, cookie);
      }
      response.cookies.set(REGION_INIT_COOKIE, "1", cookie);
    }
  }

  if (user) await noteSeen(supabase, request, response);
  return response;
}
