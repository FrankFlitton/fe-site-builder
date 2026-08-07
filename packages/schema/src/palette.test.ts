import { describe, expect, it } from "vitest";
import { applyBrandPalette, deriveBrandColors } from "./palette";
import { createSiteTheme } from "./theme";

describe("deriveBrandColors", () => {
  it("uses the brand primary as the action color and a darker shade for the strong surface", () => {
    const colors = deriveBrandColors({ primary: "#2563eb" });
    expect(colors.actionPrimary).toBe("#2563eb");
    expect(colors.surfaceStrong).not.toBe("#2563eb");
    expect(colors.contentInverse).toBe("#ffffff");
  });

  it("picks readable action text for a light primary color", () => {
    const colors = deriveBrandColors({ primary: "#fef3c7" });
    expect(colors.actionPrimaryText).toBe("#111111");
  });

  it("picks readable action text for a dark primary color", () => {
    const colors = deriveBrandColors({ primary: "#111827" });
    expect(colors.actionPrimaryText).toBe("#ffffff");
  });

  it("uses the accent color for actionSecondary only when provided", () => {
    expect(deriveBrandColors({ primary: "#2563eb" }).actionSecondary).toBeUndefined();
    expect(
      deriveBrandColors({ primary: "#2563eb", accent: "#f97316" }).actionSecondary,
    ).toBe("#f97316");
  });
});

describe("applyBrandPalette", () => {
  it("returns the theme unchanged when no palette is given", () => {
    const theme = createSiteTheme();
    expect(applyBrandPalette(theme, undefined)).toBe(theme);
  });

  it("overrides only the derived color slots, leaving the rest of the theme intact", () => {
    const theme = createSiteTheme("editorial-craft");
    const result = applyBrandPalette(theme, { primary: "#2563eb" });
    expect(result.color.actionPrimary).toBe("#2563eb");
    expect(result.space).toBe(theme.space);
    expect(result.id).toBe(theme.id);
  });
});
