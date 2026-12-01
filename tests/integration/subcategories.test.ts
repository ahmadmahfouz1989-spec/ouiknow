import { afterAll, describe, expect, it } from "vitest";
import { admin, categoryId, cleanupUsers, createProfile, createUser } from "./helpers";
import { createSubcategory, grantSubcategory, slugFromName } from "@/lib/admin/specializations";
import { allowedSubcategorySlugs, forgetSubcategories, subcategoryMessages } from "@/lib/subcategories";
import { asAttributes } from "@/lib/attributes";

// Subcategories live in the database: Home maintenance keeps its old
// trade codes and gains the new ones, admins add more, and a provider who
// asked for one gets it on their profile.
describe("subcategories", () => {
  const added: string[] = [];
  afterAll(async () => {
    if (added.length) await admin.from("subcategories").delete().in("id", added);
    forgetSubcategories();
    await cleanupUsers();
  });

  it("has Home maintenance's old and new trades, with their labels", async () => {
    forgetSubcategories();
    const allowed = await allowedSubcategorySlugs("maintenance");
    for (const code of ["plumber", "air_conditioning", "pest_control", "solar", "general_contracting", "tile_polishing"]) expect(allowed.has(code)).toBe(true);
    expect(allowed.size).toBeGreaterThanOrEqual(21);
    const ar = (await subcategoryMessages("ar")) as { Trades: Record<string, string> };
    expect(ar.Trades.plumber).toBe("سبّاك");
    expect(ar.Trades.cctv).toBe("تركيب كاميرات مراقبة");
  });

  it("makes codes from English names, never the same twice", async () => {
    expect(slugFromName("Pool maintenance")).toBe("pool_maintenance");
    expect(slugFromName("Tile & Marble")).toBe("tile_and_marble");
    expect(slugFromName("3D printing")).toBe("s_3d_printing");
    const category = await categoryId("maintenance");
    const a = await createSubcategory(admin, category, "Test pool care", "تجربة مسابح");
    const b = await createSubcategory(admin, category, "Test pool care", "تجربة مسابح ٢");
    added.push(a.id, b.id);
    expect(a.slug).toBe("test_pool_care");
    expect(b.slug).toBe("test_pool_care_2");
  });

  it("keeps a hidden subcategory on profiles that have it, but offers it to no one new", async () => {
    const { data } = await admin.from("subcategories").select("id, slug").eq("slug", "test_pool_care_2").single();
    await admin.from("subcategories").update({ status: "hidden" }).eq("id", data!.id);
    forgetSubcategories();
    expect((await allowedSubcategorySlugs("maintenance")).has(data!.slug)).toBe(false);
    expect((await allowedSubcategorySlugs("maintenance", [data!.slug])).has(data!.slug)).toBe(true);
  });

  it("adds an approved specialization to the provider's profile and tells them", async () => {
    const user = await createUser("spec-provider");
    const profileId = await createProfile(user, "maintenance", "provider", { trades: ["plumber"] });
    await grantSubcategory(admin, { userId: user.id, categoryId: await categoryId("maintenance"), categorySlug: "maintenance", name: "Pool care" }, "test_pool_care");
    const { data: profile } = await admin.from("generic_profiles").select("attributes").eq("id", profileId).single();
    expect(asAttributes(profile!.attributes).trades).toEqual(["plumber", "test_pool_care"]);
    const { data: bell } = await admin.from("notifications").select("type, payload").eq("user_id", user.id);
    expect(bell).toEqual([{ type: "specialization_approved", payload: { category_slug: "maintenance", name: "Pool care" } }]);
  });

  it("only takes a repair job for a trade on the list", async () => {
    const user = await createUser("spec-customer");
    const { data: district } = await admin.from("locations").select("id").eq("level", "district").limit(1).single();
    const job = (service: string) =>
      admin.from("errand_orders").insert({
        seeker_user_id: user.id,
        category: "maintenance",
        service,
        description: "Test job",
        pickup_district_id: district!.id,
        timing: "asap",
        open_until: new Date(Date.now() + 3_600_000).toISOString(),
      });
    expect((await job("not_a_trade")).error?.message).toMatch(/unknown service/);
    expect((await job("solar")).error).toBeNull();
  });
});
