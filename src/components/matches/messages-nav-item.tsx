"use client";

import { useEffect, useState } from "react";
import { useActiveKey } from "@/components/shell/nav-active";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { ChatIcon } from "@/components/nav-icons";
import { UNREAD_CHANGED_EVENT } from "@/lib/unread-events";
import { nativeCalls } from "@/lib/native-app";

// One count for the whole page: the side menu and the phone's tab bar both
// show it, and asked separately they doubled the requests.
let shared = 0;
const listeners = new Set<(n: number) => void>();
let stop: (() => void) | null = null;

function startPolling() {
  // `load` is hoisted: the timer can start first, so a 401 can stop it.
  const interval = setInterval(load, 30000);
  function load() {
    fetch("/api/inbox/unread")
      .then((res) => {
        // Not signed in (a visitor looking around): nothing to count.
        if (res.status === 401) {
          clearInterval(interval);
          return { count: 0 };
        }
        return res.json();
      })
      .then((body: { count?: number }) => {
        // Unread messages plus calls missed and not looked at yet.
        shared = body.count ?? 0;
        for (const l of listeners) l(shared);
        // The app icon shows the same number (iPhone, apps from 1.6).
        nativeCalls()?.setBadge?.({ count: shared }).catch(() => {});
      })
      .catch(() => {});
  }
  load();
  window.addEventListener(UNREAD_CHANGED_EVENT, load);
  return () => {
    clearInterval(interval);
    window.removeEventListener(UNREAD_CHANGED_EVENT, load);
  };
}

function useUnreadCount(signedIn: boolean) {
  const [unreadCount, setUnreadCount] = useState(shared);

  useEffect(() => {
    // A visitor has no messages: don't ask.
    if (!signedIn) return;
    listeners.add(setUnreadCount);
    if (!stop) stop = startPolling();
    return () => {
      listeners.delete(setUnreadCount);
      if (listeners.size === 0) {
        stop?.();
        stop = null;
      }
    };
  }, [signedIn]);

  return unreadCount;
}

export function MessagesSidebarItem({ signedIn = true }: { signedIn?: boolean }) {
  const t = useTranslations("Nav");
  const active = useActiveKey() === "messages";
  const unreadCount = useUnreadCount(signedIn);

  return (
    <Link
      href="/messages"
      className={`relative flex items-center gap-3 rounded-xl px-3 py-2 text-[15px] transition-colors ${
        active
          ? "bg-surface-sunken font-semibold text-ink"
          : "text-muted hover:bg-surface-sunken hover:text-ink"
      }`}
    >
      <ChatIcon className="h-[22px] w-[22px] shrink-0" />
      <span>{t("messages")}</span>
      {unreadCount > 0 && (
        <span className="inline-flex items-center justify-center h-5 min-w-5 px-1.5 rounded-full bg-primary text-on-primary text-[11px] font-semibold">
          {unreadCount > 9 ? "9+" : unreadCount}
        </span>
      )}
    </Link>
  );
}

export function MessagesTabItem({ signedIn = true }: { signedIn?: boolean }) {
  const t = useTranslations("Nav");
  const active = useActiveKey() === "messages";
  const unreadCount = useUnreadCount(signedIn);

  return (
    <Link
      href="/messages"
      replace
      className={`tab-item relative flex flex-1 flex-col items-center gap-0.5 py-1 text-[11px] transition-[color,transform] active:scale-90 ${
        active ? "font-semibold text-primary" : "text-muted"
      }`}
    >
      <span className="relative">
        <ChatIcon className="h-[22px] w-[22px]" />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -end-1.5 inline-flex items-center justify-center h-4 min-w-4 px-1 rounded-full bg-primary text-on-primary text-[10px] font-semibold">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </span>
      {t("messages")}
    </Link>
  );
}
