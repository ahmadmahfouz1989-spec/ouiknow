import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { sessionUser } from "@/lib/supabase/session-user";
import { EVENT_NAMES } from "@/lib/track";
import { APP_USER_AGENT_MARKER } from "@/lib/app-user-agent";

const bodySchema = z.object({
  name: z.enum(EVENT_NAMES),
  props: z.record(z.string().max(40), z.union([z.string().max(100), z.number(), z.boolean()])).refine((p) => Object.keys(p).length <= 10),
  anonId: z.string().max(64).nullable().optional(),
});

/**
 * Saves one product event (src/lib/track.ts). Open to visitors too: the
 * first open and the language come before sign-in. The person comes from
 * the session, never from the request body.
 */
export async function POST(request: Request) {
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid" }, { status: 400 });

  const user = await sessionUser(await createClient());
  const platform = (request.headers.get("user-agent") ?? "").includes(APP_USER_AGENT_MARKER) ? "app" : "web";
  // A first open that arrived through a redirect (the short /delivery link)
  // lost its tags on the way: the source cookie set on arrival still has it.
  const props = { ...parsed.data.props };
  if (parsed.data.name === "app_first_open" && !props.source) {
    const cookie = (await cookies()).get("ok_src")?.value;
    if (cookie) props.source = cookie.slice(0, 60);
  }
  const { error } = await createAdminClient()
    .from("app_events")
    .insert({ name: parsed.data.name, props, anon_id: parsed.data.anonId ?? null, user_id: user?.id ?? null, platform });
  if (error) return NextResponse.json({ error: "save_failed" }, { status: 500 });
  return new NextResponse(null, { status: 204 });
}
