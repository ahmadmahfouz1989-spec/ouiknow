import { after, NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireAdmin } from "@/lib/admin/auth";
import { createBroadcast, deliverBroadcast } from "@/lib/broadcast";

const bodySchema = z.object({
  requestId: z.string().uuid(),
  title: z.string().trim().min(2).max(80),
  body: z.string().trim().min(2).max(2000),
  userIds: z.array(z.string().uuid()).min(1).max(500),
});

/**
 * An in-app message (bell + push) to the people picked on the journey page:
 * a broadcast to exactly them, so it shows in Broadcasts with its delivery
 * totals too. Each person's follow-up log records it.
 */
export async function POST(request: Request) {
  const supabase = await createClient();
  const admin = await requireAdmin(supabase);
  if (!admin) return NextResponse.json({ error: "Admin access required" }, { status: 403 });

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid" }, { status: 400 });
  const { requestId, title, body, userIds } = parsed.data;

  const db = createAdminClient();
  const saved = await createBroadcast(db, { requestId, createdBy: admin.userId, title, body, target: { audience: "selected", userIds } });
  if (!saved.id) return NextResponse.json({ error: "no_recipients" }, { status: 422 });

  if (saved.created) {
    await db
      .from("user_followup_events")
      .insert(userIds.map((user_id) => ({ user_id, admin_id: admin.userId, kind: "message", detail: `${title}: ${body}`.slice(0, 2000) })));
    after(() => deliverBroadcast(createAdminClient(), saved.id));
  }
  return NextResponse.json({ id: saved.id, recipients: saved.recipients }, { status: saved.created ? 201 : 200 });
}
