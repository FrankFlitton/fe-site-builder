import { describe, expect, it } from "vitest";
import { mergeThemes } from "./theme";

describe("mergeThemes", () => {
  it("falls back to defaults when no overrides are given", () => {
    expect(mergeThemes()).toEqual({
      palette: "neutral",
      appearance: "light",
      density: "normal",
      radius: "soft",
      typography: "editorial",
    });
  });

  it("applies overrides in order, root to leaf, leaf wins", () => {
    const resolved = mergeThemes(
      { palette: "brand" },
      { appearance: "inverted" },
      { palette: "accent" },
    );
    expect(resolved.palette).toBe("accent");
    expect(resolved.appearance).toBe("inverted");
    expect(resolved.density).toBe("normal");
  });

  it("ignores undefined overrides", () => {
    expect(mergeThemes(undefined, { radius: "round" }, undefined).radius).toBe(
      "round",
    );
  });
});
