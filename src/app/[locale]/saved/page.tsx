import { redirect } from "@/i18n/navigation";
import { currentUser } from "@/lib/supabase/server";
import AppShell from "@/components/app-shell";
import SavedClient from "./saved-client";

export default async function SavedPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const user = await currentUser();

  if (!user) {
    redirect({ href: "/login", locale });
  }

  return (
    <AppShell active="saved">
      <SavedClient />
    </AppShell>
  );
}
