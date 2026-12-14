"use client";

import { useLayoutEffect, useRef } from "react";
import { Link, usePathname } from "@/i18n/navigation";
import { activeKeyOf, type ActiveKey } from "@/lib/active-nav";
import FlashNewsBar from "@/components/shell/flash-news-bar";
import PageTransition from "@/components/motion/page-transition";
import { APP_MAIN_ID } from "@/components/shell/mobile-chrome";

export function useActiveKey(): ActiveKey {
  return activeKeyOf(usePathname());
}

/** A sidebar or tab link that lights up on its own pages. */
export function NavLink({
  href,
  match,
  replace,
  className,
  on,
  off,
  children,
}: {
  href: string;
  match: ActiveKey;
  replace?: boolean;
  className: string;
  on: string;
  off: string;
  children: React.ReactNode;
}) {
  const active = useActiveKey() === match;
  return (
    <Link href={href} replace={replace} aria-current={active ? "page" : undefined} className={`${className} ${active ? on : off}`}>
      {children}
    </Link>
  );
}

/** Shown only while you're in that service (the sidebar lists it even before you have a profile there). */
export function WhileIn({ slug, children }: { slug: string; children: React.ReactNode }) {
  return useActiveKey() === slug ? children : null;
}

/**
 * The scrolling middle of the frame: news on top (not on Messages, which
 * fills the screen exactly), then the page. A new page starts at the top
 * and comes in with its little transition; the frame around it stays put.
 */
export function AppMain({ className, children }: { className: string; children: React.ReactNode }) {
  const pathname = usePathname();
  const messages = activeKeyOf(pathname) === "messages";
  const main = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    main.current?.scrollTo({ top: 0 });
  }, [pathname]);
  return (
    <main ref={main} id={APP_MAIN_ID} className={className}>
      {/* Messages fills the screen exactly (h-full: its own panels scroll).
          Every other page grows with its content (min-h-full): with h-full a
          long page spilled out of this box, and the last button (Send on New
          order) stayed under the tabs. */}
      {!messages && <FlashNewsBar />}
      <PageTransition key={pathname} className={messages ? "h-full" : "min-h-full"}>
        {children}
      </PageTransition>
    </main>
  );
}
