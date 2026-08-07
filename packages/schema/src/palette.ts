import { colord } from "colord";
import type { BrandPalette } from "./brand";
import type { SiteTheme, SiteThemeColor } from "./theme";

/**
 * Derives the semantic color slots a brand palette should override on top
 * of a base SiteTheme's colors. Deliberately minimal — just what the
 * renderer actually needs (action + strong-surface colors), not a full
 * tint/shade/tone/harmony system. `colord`'s core API (no plugins) is
 * enough for this: brightness-based text contrast and a single darken
 * step for the "strong" surface.
 */
export function deriveBrandColors(
  palette: BrandPalette,
): Partial<SiteThemeColor> {
  const primary = colord(palette.primary);
  const isDark = primary.brightness() < 0.55;

  const overrides: Partial<SiteThemeColor> = {
    actionPrimary: palette.primary,
    actionPrimaryText: isDark ? "#ffffff" : "#111111",
    surfaceStrong: primary.darken(0.15).toHex(),
    contentInverse: "#ffffff",
  };

  if (palette.accent) overrides.actionSecondary = palette.accent;

  return overrides;
}

/** Applies a brand palette's derived colors on top of a base site theme. */
export function applyBrandPalette(theme: SiteTheme, palette: BrandPalette | undefined): SiteTheme {
  if (!palette) return theme;
  return { ...theme, color: { ...theme.color, ...deriveBrandColors(palette) } };
}
