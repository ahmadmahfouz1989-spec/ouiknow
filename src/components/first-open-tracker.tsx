"use client";

import { useEffect } from "react";
import { track } from "@/lib/track";
import { trafficSource } from "@/lib/traffic-source";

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
    // Where they came from (an ad's tags, the app the link was opened in, the
    // site that sent them) and the page they landed on, so visitors who
    // never sign up are counted by source too.
    const params = new URLSearchParams(window.location.search);
    const props: Record<string, string> = { landing: window.location.pathname.slice(0, 100) };
    const source = trafficSource({ params, userAgent: navigator.userAgent, referrer: document.referrer });
    if (source) props.source = source;
    for (const key of ["utm_medium", "utm_campaign"]) {
      const value = params.get(key);
      if (value) props[key] = value.slice(0, 100);
    }
    track("app_first_open", props);
  }, []);
  return null;
}
