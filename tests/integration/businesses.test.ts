import { afterAll, describe, expect, it } from "vitest";
import { admin, cleanupUsers, createProfile, createUser } from "./helpers";
import { loadBusinessPage, socialUrl, syncProfileBusiness } from "@/lib/businesses";

// Business and organization pages: a company's services in several
// categories gather on one page; a person's own profile has none.
describe("business pages", () => {
  afterAll(cleanupUsers);

  it("gathers a company's services from several categories on one page", async () => {
    const owner = await createUser("biz-owner");
    const legal = await createProfile(owner, "legal", "provider", { providerType: "company", subcategories: ["lawyer"], yearsExperience: 12 }, { fullName: "Haddad & Partners" });
    const finance = await createProfile(owner, "finance", "provider", { providerType: "company", subcategories: ["tax"] }, { fullName: "Haddad & Partners" });
    const profiles = (await admin.from("generic_profiles").select("id, user_id, full_name, attributes").in("id", [legal, finance])).data!;
    const ids = await Promise.all(profiles.map((p) => syncProfileBusiness(admin, p)));
    expect(ids[0]).toBeTruthy();
    expect(ids[1]).toBe(ids[0]);

    const page = await loadBusinessPage(admin, ids[0]!);
    expect(page?.name).toBe("Haddad & Partners");
    expect(page?.kind).toBe("company");
    expect(page?.services.map((s) => s.category.slug).sort()).toEqual(["finance", "legal"]);
    expect((await admin.from("business_members").select("role").eq("business_id", ids[0]!).eq("user_id", owner.id)).data).toEqual([{ role: "owner" }]);
  });

  it("leaves an individual's profile without a page, and unlinks one that becomes individual", async () => {
    const person = await createUser("biz-person");
    const id = await createProfile(person, "digital", "provider", { providerType: "organization", subcategories: ["web_development"] }, { fullName: "Code Club" });
    const row = (await admin.from("generic_profiles").select("id, user_id, full_name, attributes").eq("id", id).single()).data!;
    expect(await syncProfileBusiness(admin, row)).toBeTruthy();
    const { data: biz } = await admin.from("businesses").select("kind").eq("owner_user_id", person.id).single();
    expect(biz?.kind).toBe("organization");
    await syncProfileBusiness(admin, { ...row, attributes: { providerType: "individual" } });
    expect((await admin.from("generic_profiles").select("business_id").eq("id", id).single()).data?.business_id).toBeNull();
  });

  it("hides pending services and turns handles into links", async () => {
    const owner = await createUser("biz-pending");
    const id = await createProfile(owner, "media", "provider", { providerType: "company", subcategories: ["photography"] }, { approved: false, fullName: "Lens Studio" });
    const row = (await admin.from("generic_profiles").select("id, user_id, full_name, attributes").eq("id", id).single()).data!;
    const businessId = await syncProfileBusiness(admin, row);
    expect((await loadBusinessPage(admin, businessId!))?.services).toEqual([]);
    expect(socialUrl("instagram", "@lens.studio")).toBe("https://instagram.com/lens.studio");
    expect(socialUrl("facebook", "https://facebook.com/lens")).toBe("https://facebook.com/lens");
    expect(socialUrl("instagram", "not a handle!")).toBeNull();
  });
});
