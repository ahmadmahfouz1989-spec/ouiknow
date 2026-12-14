import AppShell from "@/components/app-shell";

/**
 * Every app page (Home, services, orders, messages, profile...) inside one
 * frame: the sidebar, the phone's top bar and tabs are drawn once and stay
 * while you move between pages -- only the middle changes. Before, each page
 * drew its own frame, so every tap blanked the whole screen and asked the
 * server again who you are.
 */
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return <AppShell>{children}</AppShell>;
}
