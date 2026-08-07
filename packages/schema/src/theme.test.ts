import { describe, expect, it } from "vitest";
import { createSiteTheme, mergeThemes } from "./theme";

describe("createSiteTheme", () => {
  it("defaults to the modern-service family", () => {
    const theme = createSiteTheme();
    expect(theme.id).toBe("modern-service");
    expect(theme.color.actionPrimary).toBeTruthy();
  });

  it("returns independent color/shape objects across calls (no shared mutation)", () => {
    const a = createSiteTheme("editorial-craft");
    const b = createSiteTheme("editorial-craft");
    a.color.actionPrimary = "#000000";
    expect(b.color.actionPrimary).not.toBe("#000000");
  });

  it.each([
    "trade-bold",
    "workshop-precision",
    "retail-fresh",
    "salon-glow",
  ] as const)("creates a fully-populated theme for the SMB family %s", (family) => {
    const theme = createSiteTheme(family);
    expect(theme.id).toBe(family);
    expect(theme.color.actionPrimary).toBeTruthy();
    expect(theme.color.actionPrimaryText).toBeTruthy();
  });
});

describe("mergeThemes", () => {
  it("returns the base theme unchanged when no overrides are given", () => {
    const base = createSiteTheme("quiet-luxury");
    expect(mergeThemes(base)).toEqual(base);
  });

  it("applies overrides in order, root to leaf, leaf wins", () => {
    const base = createSiteTheme("modern-service");
    const resolved = mergeThemes(
      base,
      { color: { actionPrimary: "#111111" } },
      { space: "generous" },
      { color: { actionPrimary: "#222222" } },
    );
    expect(resolved.color.actionPrimary).toBe("#222222");
    expect(resolved.space).toBe("generous");
    // Unrelated color fields are preserved from the base, not wiped by the partial override.
    expect(resolved.color.surfaceDefault).toBe(base.color.surfaceDefault);
  });

  it("ignores undefined overrides", () => {
    const base = createSiteTheme("modern-service");
    expect(mergeThemes(base, undefined, { motion: "subtle" }, undefined).motion).toBe(
      "subtle",
    );
  });
});
