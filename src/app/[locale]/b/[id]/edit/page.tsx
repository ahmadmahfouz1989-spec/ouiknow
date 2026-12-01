import { notFound } from "next/navigation";
import { redirect } from "@/i18n/navigation";
import AppShell from "@/components/app-shell";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import BusinessEditForm from "./business-edit-form";

/** The owner edits their business or organization page. */
export default async function EditBusinessPage({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect({ href: `/login?next=/b/${id}/edit`, locale });
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const db = createAdminClient();
  const { data: b } = await db.from("businesses").select("*").eq("id", id).maybeSingle();
  if (!b || b.owner_user_id !== user!.id) notFound();
  const { data: district } = b.district_id ? await db.from("locations").select("parent_location_id").eq("id", b.district_id).maybeSingle() : { data: null };
  return (
    <AppShell active="profile">
      <BusinessEditForm
        business={{
          id: b.id,
          kind: b.kind === "organization" ? "organization" : "company",
          name: b.name,
          logoUrl: b.logo_url,
          description: b.description ?? "",
          website: b.website ?? "",
          instagram: b.instagram ?? "",
          facebook: b.facebook ?? "",
          governorateId: district?.parent_location_id ?? null,
          districtId: b.district_id,
          areaId: b.area_id,
          address: b.address ?? "",
        }}
      />
    </AppShell>
  );
}
