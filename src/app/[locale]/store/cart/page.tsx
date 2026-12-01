import AppShell from "@/components/app-shell";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { loadCatalog } from "@/lib/store";
import { accountBasics } from "@/lib/account-basics";
import CartClient from "./cart-client";

/** The cart, and checkout: where to deliver, who to call, cash on delivery. */
export default async function CartPage() {
  const db = createAdminClient();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const [catalog, basics] = await Promise.all([loadCatalog(db), user ? accountBasics(db, user.id) : Promise.resolve(null)]);
  return (
    <AppShell active="feed">
      <CartClient catalog={catalog} signedIn={!!user} name={basics?.fullName ?? ""} phone={basics?.contactPhone ?? ""} />
    </AppShell>
  );
}
