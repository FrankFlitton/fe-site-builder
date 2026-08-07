export type ThemeFamilyId =
  | "editorial-craft"
  | "modern-service"
  | "playful-community"
  | "quiet-luxury"
  | "trade-bold"
  | "workshop-precision"
  | "retail-fresh"
  | "salon-glow";

export type ThemeSpace = "compact" | "comfortable" | "generous";
export type ThemeRadius = "square" | "soft" | "pill";
export type ThemeBorder = "none" | "subtle" | "strong";
export type ThemeImageTreatment = "natural" | "warm" | "monochrome" | "duotone";
export type ThemeMotion = "none" | "subtle";
export type ThemeTypography = "display" | "editorial" | "technical";

/**
 * Flat semantic color slots, resolved to CSS custom properties at render
 * time. The model reasons in these names, never in raw hex/oklch values —
 * see systemPrompt.ts.
 */
export interface SiteThemeColor {
  canvas: string;
  surfaceDefault: string;
  surfaceSubdued: string;
  surfaceStrong: string;
  contentPrimary: string;
  contentSecondary: string;
  contentInverse: string;
  actionPrimary: string;
  actionPrimaryText: string;
  actionSecondary: string;
}

export interface ThemeShape {
  radius: ThemeRadius;
  border: ThemeBorder;
}

export interface SiteTheme {
  id: ThemeFamilyId;
  color: SiteThemeColor;
  typography: ThemeTypography;
  space: ThemeSpace;
  shape: ThemeShape;
  imageTreatment: ThemeImageTreatment;
  motion: ThemeMotion;
}

/** A section may override a bounded subset of the site theme, cascading to descendants. */
export interface SectionThemeOverride {
  color?: Partial<SiteThemeColor>;
  typography?: ThemeTypography;
  space?: ThemeSpace;
  shape?: Partial<ThemeShape>;
  imageTreatment?: ThemeImageTreatment;
  motion?: ThemeMotion;
}

const THEME_FAMILIES: Record<ThemeFamilyId, SiteTheme> = {
  "editorial-craft": {
    id: "editorial-craft",
    color: {
      canvas: "#faf7f2",
      surfaceDefault: "#ffffff",
      surfaceSubdued: "#f3ede3",
      surfaceStrong: "#2c2620",
      contentPrimary: "#241f19",
      contentSecondary: "#6b5f4f",
      contentInverse: "#f7f2ea",
      actionPrimary: "#8a5a35",
      actionPrimaryText: "#ffffff",
      actionSecondary: "#2c2620",
    },
    typography: "editorial",
    space: "generous",
    shape: { radius: "soft", border: "subtle" },
    imageTreatment: "warm",
    motion: "subtle",
  },
  "modern-service": {
    id: "modern-service",
    color: {
      canvas: "#ffffff",
      surfaceDefault: "#ffffff",
      surfaceSubdued: "#f1f5f9",
      surfaceStrong: "#0f172a",
      contentPrimary: "#0f172a",
      contentSecondary: "#475569",
      contentInverse: "#f8fafc",
      actionPrimary: "#2563eb",
      actionPrimaryText: "#ffffff",
      actionSecondary: "#0f172a",
    },
    typography: "technical",
    space: "comfortable",
    shape: { radius: "soft", border: "strong" },
    imageTreatment: "natural",
    motion: "none",
  },
  "playful-community": {
    id: "playful-community",
    color: {
      canvas: "#fffdf5",
      surfaceDefault: "#ffffff",
      surfaceSubdued: "#fef3c7",
      surfaceStrong: "#7c2d12",
      contentPrimary: "#292524",
      contentSecondary: "#78716c",
      contentInverse: "#fff7ed",
      actionPrimary: "#ea580c",
      actionPrimaryText: "#ffffff",
      actionSecondary: "#7c2d12",
    },
    typography: "display",
    space: "comfortable",
    shape: { radius: "pill", border: "none" },
    imageTreatment: "natural",
    motion: "subtle",
  },
  "quiet-luxury": {
    id: "quiet-luxury",
    color: {
      canvas: "#f7f7f5",
      surfaceDefault: "#ffffff",
      surfaceSubdued: "#eceae4",
      surfaceStrong: "#111111",
      contentPrimary: "#111111",
      contentSecondary: "#5a5a56",
      contentInverse: "#f5f5f0",
      actionPrimary: "#111111",
      actionPrimaryText: "#ffffff",
      actionSecondary: "#5a5a56",
    },
    typography: "editorial",
    space: "generous",
    shape: { radius: "square", border: "subtle" },
    imageTreatment: "monochrome",
    motion: "none",
  },
  "trade-bold": {
    id: "trade-bold",
    color: {
      canvas: "#f5f4f0",
      surfaceDefault: "#ffffff",
      surfaceSubdued: "#e8e6dd",
      surfaceStrong: "#1c1c1a",
      contentPrimary: "#1a1a18",
      contentSecondary: "#54524a",
      contentInverse: "#fdfaf0",
      actionPrimary: "#f5a623",
      actionPrimaryText: "#1a1a18",
      actionSecondary: "#1c1c1a",
    },
    typography: "technical",
    space: "compact",
    shape: { radius: "square", border: "strong" },
    imageTreatment: "duotone",
    motion: "none",
  },
  "workshop-precision": {
    id: "workshop-precision",
    color: {
      canvas: "#f2f2f2",
      surfaceDefault: "#ffffff",
      surfaceSubdued: "#e3e4e6",
      surfaceStrong: "#1b1f24",
      contentPrimary: "#16181b",
      contentSecondary: "#52585f",
      contentInverse: "#f5f6f7",
      actionPrimary: "#d62828",
      actionPrimaryText: "#ffffff",
      actionSecondary: "#1b1f24",
    },
    typography: "display",
    space: "compact",
    shape: { radius: "square", border: "none" },
    imageTreatment: "monochrome",
    motion: "subtle",
  },
  "retail-fresh": {
    id: "retail-fresh",
    color: {
      canvas: "#fdfcf9",
      surfaceDefault: "#ffffff",
      surfaceSubdued: "#eaf5f2",
      surfaceStrong: "#0f3d3e",
      contentPrimary: "#1c1c1c",
      contentSecondary: "#5c6660",
      contentInverse: "#f5fbfa",
      actionPrimary: "#127475",
      actionPrimaryText: "#ffffff",
      actionSecondary: "#ff8a65",
    },
    typography: "technical",
    space: "generous",
    shape: { radius: "pill", border: "subtle" },
    imageTreatment: "warm",
    motion: "none",
  },
  "salon-glow": {
    id: "salon-glow",
    color: {
      canvas: "#fdf6f4",
      surfaceDefault: "#ffffff",
      surfaceSubdued: "#f7e7e3",
      surfaceStrong: "#4a2c2a",
      contentPrimary: "#2b1e1c",
      contentSecondary: "#7a615d",
      contentInverse: "#fdf6f4",
      actionPrimary: "#b8536a",
      actionPrimaryText: "#ffffff",
      actionSecondary: "#4a2c2a",
    },
    typography: "editorial",
    space: "comfortable",
    shape: { radius: "pill", border: "strong" },
    imageTreatment: "duotone",
    motion: "subtle",
  },
};

export const DEFAULT_THEME_FAMILY: ThemeFamilyId = "modern-service";

export function createSiteTheme(family: ThemeFamilyId = DEFAULT_THEME_FAMILY): SiteTheme {
  const base = THEME_FAMILIES[family];
  return { ...base, color: { ...base.color }, shape: { ...base.shape } };
}

/** Merges a site theme with cascading overrides, root to leaf; later entries win per-field. */
export function mergeThemes(
  base: SiteTheme,
  ...overrides: Array<SectionThemeOverride | undefined>
): SiteTheme {
  return overrides.reduce<SiteTheme>((acc, override) => {
    if (!override) return acc;
    return {
      ...acc,
      color: override.color ? { ...acc.color, ...override.color } : acc.color,
      typography: override.typography ?? acc.typography,
      space: override.space ?? acc.space,
      shape: override.shape ? { ...acc.shape, ...override.shape } : acc.shape,
      imageTreatment: override.imageTreatment ?? acc.imageTreatment,
      motion: override.motion ?? acc.motion,
    };
  }, base);
}
