import { defineRouting } from "next-intl/routing";

export const routing = defineRouting({
  locales: ["en", "ar"],
  defaultLocale: "en",
  localePrefix: "always",
  // Kept a year: by default it lasts only the session, and the phone apps
  // lose session cookies whenever they're closed or reloaded (Android can
  // reload on the way back from the camera) -- then Arabic became English.
  localeCookie: { maxAge: 60 * 60 * 24 * 365 },
});
