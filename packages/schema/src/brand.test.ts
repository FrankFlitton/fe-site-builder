import { describe, expect, it } from "vitest";
import { isBrandCapsuleMeaningful, isBrandProfile, toBrandCapsule } from "./brand";

describe("brand capsule", () => {
  it("preserves expanded onboarding context for ordinary generation", () => {
    const capsule = toBrandCapsule({
      industryVerticals: ["coffee", "hospitality"],
      offerings: "subscription coffee",
      audience: "remote workers",
      differentiator: "direct trade",
      colorPreference: "forest green",
    });

    expect(capsule).toMatchObject({
      verticals: ["coffee", "hospitality"],
      offerings: "subscription coffee",
      audience: "remote workers",
      differentiator: "direct trade",
      color_preference: "forest green",
    });
    expect(isBrandCapsuleMeaningful(capsule)).toBe(true);
  });

  it("validates business profiles before they cross the API boundary", () => {
    expect(isBrandProfile({ name: "Acme", palette: { primary: "#123456", neutralHint: "warm" } })).toBe(true);
    expect(isBrandProfile({ name: 7 })).toBe(false);
    expect(isBrandProfile({ palette: { primary: "#123456", neutralHint: "loud" } })).toBe(false);
  });
});
