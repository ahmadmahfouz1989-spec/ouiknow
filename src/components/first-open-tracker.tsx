"use client";

import { useEffect } from "react";
import { track } from "@/lib/track";

const KEY = "ok_first_open";

/** Records the very first time ouiKnow is opened on this phone or browser. */
export default function FirstOpenTracker() {
  useEffect(() => {
    try {
      if (window.localStorage.getItem(KEY)) return;
      window.localStorage.setItem(KEY, new Date().toISOString());
    } catch {
      return;
    }
    track("app_first_open");
  }, []);
  return null;
}
