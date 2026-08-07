import { describe, expect, it } from "vitest";
import { isBrandCapsuleMeaningful, toBrandCapsule } from "./brand";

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
});
