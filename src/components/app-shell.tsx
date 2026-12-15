import { cookies } from "next/headers";
import { getLocale, getTranslations } from "next-intl/server";
import { createClient, currentUser } from "@/lib/supabase/server";
import { Link } from "@/i18n/navigation";
import BrandMark from "@/components/brand-mark";
import { ui } from "@/lib/ui";
import ThemeSwitcher from "@/components/theme-switcher";
import LocaleSwitcher from "@/components/locale-switcher";
import SignOutButton from "@/components/sign-out-button";
import ReferralClaimer from "@/components/referral-claimer";
import { pointsReleased } from "@/lib/points";
import NotificationBell from "@/components/notification-bell";
import { MessagesSidebarItem, MessagesTabItem } from "@/components/matches/messages-nav-item";
import { ProfileIcon, GridIcon, FeedIcon, BookmarkIcon, HomeIcon, BoxIcon } from "@/components/nav-icons";
import { NotificationsProvider } from "@/components/notifications/notifications-provider";
import { HideOnScroll, MatchesTabItem, MobileHeader } from "@/components/shell/mobile-chrome";
import { AppMain, NavLink, WhileIn } from "@/components/shell/nav-active";
import CategoryIcon from "@/components/category-icon";
import { ClipboardIcon, GearIcon, BagIcon, CameraIcon } from "@/components/home-icons";
import { storeInNav } from "@/lib/store";
import PullToRefresh from "@/components/shell/pull-to-refresh";
import { ToastProvider } from "@/components/toast-provider";
import { SavedProfilesProvider } from "@/components/saved-profiles-provider";
import RiderLocation from "@/components/orders/rider-location";
import DeliveryTracker from "@/components/orders/delivery-tracker";
import InstallPrompt from "@/components/install-prompt";
import PushSync from "@/components/push-sync";
import PushPrompt from "@/components/push-prompt";
import GuidedTour from "@/components/tour/guided-tour";
import HelpButton, { HelpIcon } from "@/components/tour/help-button";
import type { CategorySlug } from "@/lib/category-slugs";
import { LAST_CATEGORY_COOKIE } from "@/lib/last-category";
import { REGION_COOKIE } from "@/lib/region";
import { districtGroups } from "@/lib/region-places";
import AreaPrompt from "@/components/area-prompt";

const TAB = "tab-item flex flex-1 flex-col items-center gap-0.5 py-1 text-[11px] transition-[color,transform] active:scale-90";

// Each category's nav entry (icon matches the one seeded on that
// category's row -- see category-icon.tsx).
const CATEGORY_NAV = [
  { slug: "nanny", icon: "heart" },
  { slug: "nursing", icon: "hand" },
  { slug: "tutoring", icon: "book" },
  { slug: "maintenance", icon: "wrench" },
  { slug: "errands", icon: "scooter" },
  { slug: "cleaning", icon: "spray" },
  { slug: "beauty", icon: "lotus" },
  { slug: "car", icon: "car" },
  { slug: "legal", icon: "scale" },
  { slug: "engineering", icon: "compass" },
  { slug: "medical", icon: "stethoscope" },
  { slug: "finance", icon: "chart" },
  { slug: "digital", icon: "code" },
  { slug: "translation", icon: "globe" },
  { slug: "media", icon: "camera" },
  { slug: "events", icon: "party" },
  { slug: "education", icon: "graduation" },
] as const satisfies readonly { slug: CategorySlug; icon: string }[];

/**
 * The sidebar lists every category you have a profile in (drafts don't
 * count), plus the one you're currently in, so your dashboards are always
 * one click away. On a phone the frame works like X's app: four tabs
 * (Home, Matches -- the current category, else the last one you were in,
 * else your first -- Messages, Notifications), a top bar with your photo
 * opening a menu for everything else, and the top bar sliding away as you
 * scroll (the tabs stay).
 */
export default async function AppShell({ children }: { children: React.ReactNode }) {
  const [t, tm, supabase, user] = await Promise.all([getTranslations("Nav"), getTranslations("Menu"), createClient(), currentUser()]);
  // Asked together, not one after another: each is a trip to the database.
  const [{ data: profiles }, released, { data: account }, storeTab] = await Promise.all([
    user
      ? supabase.from("generic_profiles").select("id, role, status, moderation_status, available_now, full_name, profile_photo_url, categories(slug), locations(name_en, name_ar)").eq("user_id", user.id).neq("status", "draft")
      : Promise.resolve({ data: null }),
    // Points & invites (on the profile page): once released, invites are claimed here.
    pointsReleased(),
    user ? supabase.from("users").select("email_verified_at, phone_verified_at, area_id, intent, role").eq("id", user.id).maybeSingle() : Promise.resolve({ data: null }),
    // The Store button in the middle of the tabs: off until an admin switches it on (Admin → Store → Settings).
    storeInNav(),
  ]);
  const mySlugs = new Set((profiles ?? []).map((p) => p.categories?.slug));

  // The phone has one tab for your services: the one you're in, else the
  // one you were last in, else your first.
  const cookieStore = await cookies();
  const lastSlug = cookieStore.get(LAST_CATEGORY_COOKIE)?.value;
  const region = cookieStore.get(REGION_COOKIE)?.value ?? "";
  const myCategories = CATEGORY_NAV.filter((c) => mySlugs.has(c.slug));
  // (In a service of yours, the tab itself goes to that one.)
  const tabCategory = myCategories.find((c) => c.slug === lastSlug) ?? myCategories[0];
  // "Nanny · your request": a family's need and a provider's profile are
  // both called profiles in the data, but not to the people using them.
  const services = myCategories.map((c) => {
    const roles = new Set((profiles ?? []).filter((p) => p.categories?.slug === c.slug).map((p) => p.role));
    const mine = [roles.has("seeker") && tm("roleSeeker"), roles.has("provider") && tm("roleProvider")].filter(Boolean);
    return { slug: c.slug, icon: c.icon, label: [t(c.slug), mine.join(" + ")].filter(Boolean).join(" · ") };
  });
  // Deliveries and repair jobs live in Orders: a link of its own, not three taps away.
  const hasOrders = mySlugs.has("errands") || mySlugs.has("maintenance");
  // An approved rider: their phone's position (if they agreed) helps send them nearby orders.
  const rider = (profiles ?? []).find((p) => p.categories?.slug === "errands" && p.role === "provider" && p.moderation_status === "approved");
  const photoProfile = (profiles ?? []).find((p) => p.profile_photo_url) ?? profiles?.[0];
  // An ID an admin approved, on any of your profiles (RLS: only your own rows).
  const { count: idCount } = user && profiles?.length
    ? await supabase.from("id_documents").select("profile_id", { count: "exact", head: true }).eq("status", "approved").in("profile_id", profiles.map((p) => p.id))
    : { count: 0 };
  const idChecked = !!idCount;
  const place = photoProfile?.locations;
  const locale = await getLocale();
  const me = user
    ? {
        name: photoProfile?.full_name ?? null,
        photoUrl: photoProfile?.profile_photo_url ?? null,
        profileId: photoProfile?.id ?? null,
        place: place ? (locale === "ar" ? place.name_ar : place.name_en) : null,
        checks: {
          email: !!account?.email_verified_at,
          phone: !!account?.phone_verified_at,
          id: idChecked,
        },
      }
    : null;

  // An account from before sign-up asked for the area: a small pop-up asks
  // for it once (it's on every page until answered -- one question).
  const askArea = !!user && !!account && !account.area_id && !!account.intent && account.role !== "admin";
  const areaGroups = askArea ? await districtGroups(locale) : null;

  return (
    <ToastProvider>
      {areaGroups && <AreaPrompt groups={areaGroups} />}
      <NotificationsProvider signedIn={!!user}>
        <SavedProfilesProvider>
          <div className="flex min-h-dvh">
            <aside className="hidden sm:flex sm:flex-col sm:w-60 shrink-0 border-e border-border px-3 py-5">
              <div className="px-3 mb-5">
                <BrandMark />
              </div>

              <nav className="flex flex-col gap-0.5">
                <NavLink
                  href="/categories"
                  match="categories"
                  className="flex items-center gap-3 rounded-xl px-3 py-2 text-[15px] transition-colors"
                  on="bg-surface-sunken font-semibold text-ink"
                  off="text-muted hover:bg-surface-sunken hover:text-ink"
                >
                  <GridIcon className="h-[22px] w-[22px] shrink-0" />
                  <span>{t("categories")}</span>
                </NavLink>
                <NavLink
                  href="/feed"
                  match="feed"
                  className="flex items-center gap-3 rounded-xl px-3 py-2 text-[15px] transition-colors"
                  on="bg-surface-sunken font-semibold text-ink"
                  off="text-muted hover:bg-surface-sunken hover:text-ink"
                >
                  <FeedIcon className="h-[22px] w-[22px] shrink-0" />
                  <span>{t("home")}</span>
                </NavLink>
                <Link
                  href="/feed#explore"
                  className="flex items-center gap-3 rounded-xl px-3 py-2 text-[15px] text-muted transition-colors hover:bg-surface-sunken hover:text-ink"
                >
                  <CameraIcon className="h-[22px] w-[22px] shrink-0" />
                  <span>{tm("explore")}</span>
                </Link>
                <Link
                  href="/store"
                  className="flex items-center gap-3 rounded-xl px-3 py-2 text-[15px] text-muted transition-colors hover:bg-surface-sunken hover:text-ink"
                >
                  <BagIcon className="h-[22px] w-[22px] shrink-0" />
                  <span>{tm("store")}</span>
                </Link>
                <NavLink
                  href="/saved"
                  match="saved"
                  className="flex items-center gap-3 rounded-xl px-3 py-2 text-[15px] transition-colors"
                  on="bg-surface-sunken font-semibold text-ink"
                  off="text-muted hover:bg-surface-sunken hover:text-ink"
                >
                  <BookmarkIcon className="h-[22px] w-[22px] shrink-0" />
                  <span>{t("saved")}</span>
                </NavLink>
                {/* Your services, and the one you're looking at even without a profile there. */}
                {CATEGORY_NAV.map((c) => {
                  const link = (
                    <NavLink
                      key={c.slug}
                      href={`/categories/${c.slug}/dashboard`}
                      match={c.slug}
                      className="flex items-center gap-3 rounded-xl px-3 py-2 text-[15px] transition-colors"
                      on="bg-surface-sunken font-semibold text-ink"
                      off="text-muted hover:bg-surface-sunken hover:text-ink"
                    >
                      <CategoryIcon name={c.icon} className="h-[22px] w-[22px] shrink-0" />
                      <span>{t(c.slug)}</span>
                    </NavLink>
                  );
                  return mySlugs.has(c.slug) ? link : <WhileIn key={c.slug} slug={c.slug}>{link}</WhileIn>;
                })}
                {user && (
                  <NavLink
                    href="/orders"
                    match="orders"
                    className="flex items-center gap-3 rounded-xl px-3 py-2 text-[15px] transition-colors"
                    on="bg-surface-sunken font-semibold text-ink"
                    off="text-muted hover:bg-surface-sunken hover:text-ink"
                  >
                    <BoxIcon className="h-[22px] w-[22px] shrink-0" />
                    <span>{t("activity")}</span>
                  </NavLink>
                )}
                <MessagesSidebarItem signedIn={!!user} />
                <NotificationBell variant="sidebar" />
                {user && (
                  <HelpButton from="sidebar" className="flex items-center gap-3 rounded-xl px-3 py-2 text-start text-[15px] text-muted transition-colors hover:bg-surface-sunken hover:text-ink">
                    <HelpIcon className="h-[22px] w-[22px] shrink-0" />
                    <span>{tm("help")}</span>
                  </HelpButton>
                )}
                <NavLink
                  href="/profile"
                  match="profile"
                  className="flex items-center gap-3 rounded-xl px-3 py-2 text-[15px] transition-colors"
                  on="bg-surface-sunken font-semibold text-ink"
                  off="text-muted hover:bg-surface-sunken hover:text-ink"
                >
                  <ProfileIcon className="h-[22px] w-[22px] shrink-0" />
                  <span>{t("profile")}</span>
                </NavLink>
                <Link
                  href="/requests"
                  className="flex items-center gap-3 rounded-xl px-3 py-2 text-[15px] text-muted transition-colors hover:bg-surface-sunken hover:text-ink"
                >
                  <ClipboardIcon className="h-[22px] w-[22px] shrink-0" />
                  <span>{tm("myRequests")}</span>
                </Link>
                <Link
                  href="/settings"
                  className="flex items-center gap-3 rounded-xl px-3 py-2 text-[15px] text-muted transition-colors hover:bg-surface-sunken hover:text-ink"
                >
                  <GearIcon className="h-[22px] w-[22px] shrink-0" />
                  <span>{tm("settings")}</span>
                </Link>
              </nav>

              <div className="mt-auto flex flex-col gap-3 px-3 pt-4">
                <div className="flex items-center gap-3">
                  <ThemeSwitcher />
                  <LocaleSwitcher />
                </div>
                {/* Visitors can browse and search too (no account): sign in instead. */}
                {user ? (
                  <SignOutButton />
                ) : (
                  <div className="flex flex-col gap-2">
                    <Link href="/signup" className={ui.buttonPrimary + " text-center"}>
                      {t("signup")}
                    </Link>
                    <Link href="/login" className="text-sm font-medium text-primary">
                      {t("login")}
                    </Link>
                  </div>
                )}
              </div>
            </aside>

            <MobileHeader me={me} services={services} region={region} orders={hasOrders} />
            {user && released && <ReferralClaimer />}
            {rider && <RiderLocation available={!!rider.available_now} />}
            {rider && <DeliveryTracker />}
            <HideOnScroll />
            <PullToRefresh />

            <nav className="app-chrome-bottom sm:hidden fixed bottom-0 inset-x-0 z-30 flex items-center border-t border-border bg-background/90 backdrop-blur pt-1.5 pb-[calc(0.375rem+env(safe-area-inset-bottom))]">
              {/* Tabs switch places rather than stacking up, so back never
                  walks you through the tabs you tapped. */}
              <NavLink href="/feed" match="feed" replace className={TAB} on="font-semibold text-primary" off="text-muted">
                <HomeIcon className="h-[22px] w-[22px]" />
                {t("home")}
              </NavLink>
              <MatchesTabItem
                href={tabCategory ? `/categories/${tabCategory.slug}/dashboard` : "/categories"}
                slugs={myCategories.map((c) => c.slug)}
                className={TAB}
              />
              {storeTab && (
                <NavLink href="/store" match="store" replace className={TAB + " -mt-3"} on="font-semibold text-primary" off="font-medium text-primary">
                  <span className="grid size-11 place-items-center rounded-full bg-primary text-on-primary shadow-md ring-4 ring-background">
                    <BagIcon className="h-[22px] w-[22px]" />
                  </span>
                  {t("store")}
                </NavLink>
              )}
              {/* Activity: orders, quotes and your requests, for everyone
                  signed in. Notifications are the bell at the top. */}
              {user && (
                <NavLink href="/orders" match="orders" replace className={TAB} on="font-semibold text-primary" off="text-muted">
                  <BoxIcon className="h-[22px] w-[22px]" />
                  {t("activity")}
                </NavLink>
              )}
              <MessagesTabItem signedIn={!!user} />
              {/* Your profile, Saved, your services and settings live in
                  the menu behind your photo, as on X -- not here too. */}
            </nav>

            <InstallPrompt />
            <PushSync />
            {user && <PushPrompt />}
            {user && <GuidedTour />}

            {/* Drawn once for every page (app/[locale]/(app)/layout.tsx): only this
                middle part changes as you move around, so the tabs and menus stay put. */}
            <AppMain className="flex-1 min-w-0 h-dvh overflow-y-auto overflow-x-hidden pt-[calc(3.5rem+env(safe-area-inset-top))] pb-[calc(5rem+env(safe-area-inset-bottom))] sm:pt-0 sm:pb-0">
              {children}
            </AppMain>
          </div>
        </SavedProfilesProvider>
      </NotificationsProvider>
    </ToastProvider>
  );
}
