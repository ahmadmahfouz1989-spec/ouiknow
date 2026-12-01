import { afterAll, describe, expect, it } from "vitest";
import { admin, categoryId, cleanupUsers, createProfile, createUser } from "./helpers";
import { syncProfileBusiness } from "@/lib/businesses";
import { postContext } from "@/lib/posts";

// Explore: every post knows its service and business page (set by the
// database from the profile it's posted as), and only providers share work.
describe("explore", () => {
  afterAll(cleanupUsers);

  it("sets a post's service and business from its profile, whatever the client sends", async () => {
    const owner = await createUser("explore-biz");
    const profile = await createProfile(owner, "events", "provider", { providerType: "company", subcategories: ["dj"] }, { fullName: "Night Sound" });
    const row = (await admin.from("generic_profiles").select("id, user_id, full_name, attributes").eq("id", profile).single()).data!;
    const businessId = await syncProfileBusiness(admin, row);
    const { data: post, error } = await admin
      .from("posts")
      .insert({ user_id: owner.id, kind: "showcase", caption: "Wedding last night", posted_as_generic_profile_id: profile, category_id: await categoryId("legal") })
      .select("id, category_id, business_id")
      .single();
    expect(error).toBeNull();
    expect(post!.category_id).toBe(await categoryId("events"));
    expect(post!.business_id).toBe(businessId);
    const context = (await postContext([post!])).get(post!.id);
    expect(context?.category?.slug).toBe("events");
    expect(context?.business?.name).toBe("Night Sound");
  });

  it("lets only a provider profile share work", async () => {
    const customer = await createUser("explore-customer");
    const request = await createProfile(customer, "events", "seeker", { subcategories: ["dj"], jobDescription: "A DJ for a birthday", urgency: "flexible" });
    const { error } = await admin.from("posts").insert({ user_id: customer.id, kind: "showcase", caption: "Not mine", posted_as_generic_profile_id: request });
    expect(error?.message).toMatch(/Only a provider profile can share work/);
    const ok = await admin.from("posts").insert({ user_id: customer.id, kind: "looking_for", caption: "Need a DJ", posted_as_generic_profile_id: request });
    expect(ok.error).toBeNull();
  });
});
