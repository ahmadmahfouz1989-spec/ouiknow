import { afterAll, describe, expect, it } from "vitest";
import { admin, cleanupUsers, createProfile, createUser } from "./helpers";
import { recomputeGenericMatchesForProfile } from "@/lib/matching/generic-recompute";
import { allowedSubcategorySlugs, forgetSubcategories } from "@/lib/subcategories";
import { STANDARD_CATEGORY_SLUGS } from "@/lib/category-slugs";
import { searchableText } from "@/lib/profile-search";

// The nine standard categories: in the database with their subcategories,
// and matched on them (a lawyer for a lawyer, online work from anywhere).
describe("standard categories", () => {
  afterAll(cleanupUsers);

  it("all exist, each with its subcategories", async () => {
    forgetSubcategories();
    const { data } = await admin.from("categories").select("slug").in("slug", [...STANDARD_CATEGORY_SLUGS]);
    expect(data?.map((c) => c.slug).sort()).toEqual([...STANDARD_CATEGORY_SLUGS].sort());
    for (const slug of STANDARD_CATEGORY_SLUGS) expect((await allowedSubcategorySlugs(slug)).size, slug).toBeGreaterThanOrEqual(6);
    const events = await allowedSubcategorySlugs("events");
    for (const code of ["photo_video", "catering", "dj", "singers", "instrumentalists", "flowers", "zaffe", "event_planning", "venues", "entertainment"]) expect(events.has(code)).toBe(true);
  });

  it("matches on the subcategory, and online work from anywhere", async () => {
    const [customer, lawyer, accountant, translator] = await Promise.all(["std-customer", "std-lawyer", "std-accountant", "std-translator"].map(createUser));
    const { data: districts } = await admin.from("locations").select("id, parent_location_id").eq("level", "district").limit(2);
    const [here, far] = districts!;
    const place = (d: typeof here) => ({ districtId: d!.id, coverDistrictIds: [] });

    const lawyerProfile = await createProfile(lawyer, "legal", "provider", { ...place(here), providerType: "individual", subcategories: ["lawyer", "contracts"], yearsExperience: 10 });
    const request = await createProfile(customer, "legal", "seeker", { ...place(here), subcategories: ["contracts"], jobDescription: "A rental contract", urgency: "this_week", remoteOk: false });
    await recomputeGenericMatchesForProfile(lawyerProfile);
    const { data: match } = await admin.from("generic_matches").select("score, score_breakdown").eq("seeker_profile_id", request).eq("provider_profile_id", lawyerProfile).single();
    expect(match!.score).toBeGreaterThan(60);

    // An accountant (another category altogether) never shows up for it.
    const accountantProfile = await createProfile(accountant, "finance", "provider", { ...place(here), providerType: "company", subcategories: ["accounting"], yearsExperience: 3 });
    await recomputeGenericMatchesForProfile(accountantProfile);
    expect((await admin.from("generic_matches").select("id").eq("seeker_profile_id", request).eq("provider_profile_id", accountantProfile)).data).toEqual([]);

    // Far away but online, for a request that can be done online: full marks for place.
    const translatorProfile = await createProfile(translator, "translation", "provider", { ...place(far), providerType: "individual", subcategories: ["translation"], yearsExperience: 8, worksRemotely: true });
    const online = await createProfile(customer, "translation", "seeker", { ...place(here), subcategories: ["translation"], jobDescription: "Translate a CV", urgency: "flexible", remoteOk: true });
    await recomputeGenericMatchesForProfile(translatorProfile);
    const { data: remote } = await admin.from("generic_matches").select("score, score_breakdown").eq("seeker_profile_id", online).eq("provider_profile_id", translatorProfile).single();
    expect((remote!.score_breakdown as { location: { raw: number } }).location.raw).toBe(1);
  });

  it("finds a profile by its subcategories' names, in Arabic too", () => {
    const text = searchableText({ full_name: "Rami", attributes: { subcategories: ["lawyer"] }, locations: null, subcategoryNames: ["Lawyer", "محامي"] });
    expect(text).toContain("lawyer");
    expect(text).toContain("محامي");
  });
});
