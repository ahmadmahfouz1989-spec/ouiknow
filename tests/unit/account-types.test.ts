import { describe, expect, it } from "vitest";
import { presetProviderType, withPresetType } from "@/lib/business-profile";

// The welcome screen's account type starts the provider form as that kind
// of provider, in each category's own words.
describe("account types", () => {
  it("names a company the way each category does", () => {
    expect(presetProviderType("legal", "company")).toBe("company");
    expect(presetProviderType("beauty", "company")).toBe("salon");
    expect(presetProviderType("legal", "organization")).toBe("organization");
    expect(presetProviderType("cleaning", "individual")).toBe("individual");
    expect(presetProviderType("legal", undefined)).toBeUndefined();
    expect(presetProviderType("legal", "astronaut")).toBeUndefined();
  });

  it("only presets a new profile, and only to a type the category has", () => {
    const empty = { providerType: "", name: "x" };
    expect(withPresetType(empty, "company", ["individual", "company"]).providerType).toBe("company");
    expect(withPresetType(empty, "organization", ["individual", "team", "company"]).providerType).toBe("");
    expect(withPresetType({ providerType: "individual" }, "company", ["individual", "company"]).providerType).toBe("individual");
  });

  it("starts a business with an empty name, not the person's", () => {
    expect(withPresetType({ providerType: "", fullName: "Rami Haddad" }, "company", ["individual", "company"])).toEqual({ providerType: "company", fullName: "" });
    expect(withPresetType({ providerType: "", fullName: "Rami Haddad" }, "individual", ["individual", "company"])).toEqual({ providerType: "individual", fullName: "Rami Haddad" });
  });
});

import { profileStrength } from "@/lib/profile-growth";
describe("profile strength in the standard categories", () => {
  it("doesn't ask for working days the form never asks", () => {
    const full = profileStrength({ role: "provider", photoUrl: "x", headline: "Tax lawyer", attributes: { subcategories: ["lawyer"], shortIntro: "15 years" }, hasWork: true });
    expect(full).toEqual({ percent: 100, missing: [] });
  });
});
