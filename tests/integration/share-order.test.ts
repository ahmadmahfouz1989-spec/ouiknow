import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { admin, cleanupUsers, createProfile, createUser, type TestUser, parkProviders } from "./helpers";
import { seekerAction, providerAction, adminAction } from "@/lib/errand-order-actions";
import { parseOrderCard } from "@/lib/chat-special";

// An order nobody took, sent by hand to one rider: it opens again for
// them alone, lands in the customer's chat with them as a card, and the
// rider can turn it down from there.

const place = async (code: string) => (await admin.from("locations").select("id, parent_location_id").eq("code", code).single()).data!;

describe("sending an order to one rider", () => {
  let baabda: Awaited<ReturnType<typeof place>>;
  let customer: TestUser;
  let request: string;

  async function rider(tag: string) {
    const user = await createUser(tag);
    const id = await createProfile(user, "errands", "provider", { errandServices: ["delivery"], districtId: baabda.id });
    await admin.from("generic_profiles").update({ location_id: baabda.parent_location_id, available_now: true }).eq("id", id);
    return { user, id };
  }
  async function order(status: "open" | "no_provider") {
    const { data } = await admin
      .from("errand_orders")
      .insert({
        seeker_user_id: customer.id,
        seeker_profile_id: request,
        service: "delivery",
        description: "Two bags from the shop",
        pickup_district_id: baabda.id,
        dropoff_district_id: baabda.id,
        timing: "asap",
        status,
        open_until: new Date(Date.now() + 3600_000).toISOString(),
      })
      .select("*")
      .single();
    return data!;
  }
  const row = async (id: string) => (await admin.from("errand_orders").select("*").eq("id", id).single()).data!;
  const recipient = async (orderId: string, profileId: string) =>
    (await admin.from("errand_order_recipients").select("status").eq("order_id", orderId).eq("provider_profile_id", profileId).maybeSingle()).data;

  beforeAll(async () => {
    await parkProviders();
    baabda = await place("LB32");
    customer = await createUser("share-customer");
    request = await createProfile(customer, "errands", "seeker", { errandService: "delivery", districtId: baabda.id });
  });
  afterAll(cleanupUsers);

  it("the customer sends an order nobody took: it opens for that rider, with a card in their chat", async () => {
    const { user, id } = await rider("share-rider");
    const o = await order("no_provider");
    const result = await seekerAction(admin, o, { userId: customer.id, role: "seeker" }, "share", { profileId: id });
    expect(result.ok).toBe(true);
    expect((await row(o.id)).status).toBe("open");
    expect((await recipient(o.id, id))?.status).toBe("sent");

    const { data: match } = await admin.from("generic_matches").select("id").eq("seeker_profile_id", request).eq("provider_profile_id", id).single();
    const { data: messages } = await admin.from("generic_messages").select("sender_id, body").eq("match_id", match!.id);
    const card = messages!.map((m) => parseOrderCard(m.body)).find(Boolean);
    expect(card?.orderId).toBe(o.id);
    expect(messages![0].sender_id).toBe(customer.id);

    // Rejected from the card: the order carries on without them.
    const fresh = await row(o.id);
    expect((await providerAction(admin, fresh, { userId: user.id, role: "provider" }, "decline", {})).ok).toBe(true);
    expect((await recipient(o.id, id))?.status).toBe("declined");
    await parkProviders();
  });

  it("an admin can send it too; the same rider twice is refused", async () => {
    const { id } = await rider("share-admin-rider");
    const o = await order("open");
    const asAdmin = { userId: customer.id, role: "admin" as const };
    expect((await adminAction(admin, o, asAdmin, "share", { profileId: id })).ok).toBe(true);
    const again = await adminAction(admin, await row(o.id), asAdmin, "share", { profileId: id });
    expect(again.ok).toBe(false);
    await parkProviders();
  });

  it("a finished order can't be sent", async () => {
    const { id } = await rider("share-late-rider");
    const o = await order("open");
    await admin.from("errand_orders").update({ status: "cancelled" }).eq("id", o.id);
    const result = await seekerAction(admin, await row(o.id), { userId: customer.id, role: "seeker" }, "share", { profileId: id });
    expect(result.ok).toBe(false);
    await parkProviders();
  });
});
