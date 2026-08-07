export type ThemePalette = "brand" | "neutral" | "accent";
export type ThemeAppearance = "light" | "dark" | "inverted";
export type ThemeDensity = "compact" | "normal" | "spacious";
export type ThemeRadius = "none" | "soft" | "round";
export type ThemeTypography = "display" | "editorial" | "technical";

export interface ThemeOverride {
  palette?: ThemePalette;
  appearance?: ThemeAppearance;
  density?: ThemeDensity;
  radius?: ThemeRadius;
  typography?: ThemeTypography;
}

export type ResolvedTheme = Required<ThemeOverride>;

export const DEFAULT_THEME: ResolvedTheme = {
  palette: "neutral",
  appearance: "light",
  density: "normal",
  radius: "soft",
  typography: "editorial",
};

/** Merges theme overrides from root to leaf; later entries win per-key. */
export function mergeThemes(
  ...overrides: Array<ThemeOverride | undefined>
): ResolvedTheme {
  return overrides.reduce<ResolvedTheme>(
    (acc, override) => (override ? { ...acc, ...override } : acc),
    DEFAULT_THEME,
  );
}
