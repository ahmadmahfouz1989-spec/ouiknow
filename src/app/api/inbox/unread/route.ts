import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { requireActiveUser } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * The Messages badge: unread messages plus missed calls not looked at, one
 * count from the database (the same one the app icon shows), rather than
 * the whole conversation list every page and every 30 seconds.
 */
export async function GET() {
  const supabase = await createClient();
  const user = await requireActiveUser(supabase);
  if (!user) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });

  const db = createAdminClient();
  const [, { data: count }] = await Promise.all([
    // Their app or website is open: what was sent to them has arrived --
    // the second, grey tick on the sender's side.
    db.rpc("mark_messages_delivered", { p_user: user.id }),
    db.rpc("app_badge_count", { p_user: user.id }),
  ]);
  return NextResponse.json({ count: count ?? 0 }, { headers: { "Cache-Control": "no-store" } });
}
