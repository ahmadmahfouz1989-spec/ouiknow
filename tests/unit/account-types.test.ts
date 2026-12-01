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
});
