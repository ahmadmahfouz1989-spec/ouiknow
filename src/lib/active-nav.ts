import { isCategorySlug, type CategorySlug } from "@/lib/category-slugs";

export type ActiveKey = "categories" | CategorySlug | "feed" | "saved" | "messages" | "notifications" | "profile" | "orders" | "store";

/**
 * Which tab or sidebar entry is lit, from the address (without the locale).
 * The frame is drawn once for every page, so it reads where you are rather
 * than each page saying so.
 */
export function activeKeyOf(pathname: string): ActiveKey {
  const [first = "", second = "", third = ""] = pathname.split("/").filter(Boolean);
  switch (first) {
    case "saved":
      return "saved";
    case "messages":
      return "messages";
    case "announcements":
    case "notifications":
      return "notifications";
    case "orders":
    case "quotes":
      return "orders";
    case "store":
      return "store";
    case "profile":
    case "settings":
    case "featured":
      return "profile";
    case "welcome":
      return second === "about-you" ? "profile" : "feed";
    case "b":
      return third === "edit" ? "profile" : "feed";
    case "verify-phone":
      return "categories";
    case "categories":
      return second && isCategorySlug(second) ? second : "categories";
    case "browse":
      return isCategorySlug(second) ? second : "categories";
    default:
      return "feed";
  }
}
