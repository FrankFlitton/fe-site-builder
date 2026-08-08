/** Suggestions only, not an enforced enum — the model writes free-text voice descriptions. */
export const BRAND_VOICE_SUGGESTIONS = ["warm", "confident", "playful", "refined", "direct"] as const;
export type BrandNeutralHint = "warm" | "cool" | "neutral";
export type OnboardingStatus = "not_started" | "in_progress" | "complete";

export interface BrandPalette {
  primary: string;
  secondary?: string;
  accent?: string;
  neutralHint?: BrandNeutralHint;
}

/**
 * The canonical answer to "what must this site feel like?" — durable
 * project data, not conversation history. Editable manually (see
 * BrandSettings.tsx) and writable by the agent during onboarding via a
 * "brand" stream item (see parseSectionStream.ts / RuntimeProvider.tsx).
 */
export interface BrandProfile {
  name?: string;
  industry?: string;
  /** Specific markets or categories, e.g. ["coffee", "hospitality"]. */
  industryVerticals?: string[];
  offerings?: string;
  audience?: string;
  positioning?: string;
  differentiator?: string;
  /** Free text, e.g. "warm, confident, a little playful" — not a fixed enum. */
  voice?: string;
  desiredAction?: string;
  colorPreference?: string;
  /** Base64 data URL — fine for this frontend-only demo, no asset storage. */
  logo?: string;
  palette?: BrandPalette;
  styleSignals?: string[];
  constraints?: string[];
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}

/** Runtime validation for the browser-to-server canonical business profile. */
export function isBrandProfile(value: unknown): value is BrandProfile {
  if (typeof value !== "object" || value === null) return false;
  const profile = value as Record<string, unknown>;
  const textFields = ["name", "industry", "offerings", "audience", "positioning", "differentiator", "voice", "desiredAction", "colorPreference", "logo"];
  if (textFields.some((field) => profile[field] !== undefined && typeof profile[field] !== "string")) return false;
  if (["industryVerticals", "styleSignals", "constraints"].some((field) => profile[field] !== undefined && !isStringArray(profile[field]))) return false;
  if (profile.palette !== undefined) {
    if (typeof profile.palette !== "object" || profile.palette === null) return false;
    const palette = profile.palette as Record<string, unknown>;
    if (typeof palette.primary !== "string" || (palette.secondary !== undefined && typeof palette.secondary !== "string")
      || (palette.accent !== undefined && typeof palette.accent !== "string")
      || (palette.neutralHint !== undefined && !["warm", "cool", "neutral"].includes(String(palette.neutralHint)))) return false;
  }
  return true;
}

/** The compact projection of a BrandProfile sent to the model every turn. */
export interface BrandCapsule {
  brand?: string;
  business?: string;
  verticals?: string[];
  offerings?: string;
  audience?: string;
  differentiator?: string;
  voice?: string;
  goal?: string;
  color_preference?: string;
  visual_direction?: string[];
  palette?: { primary: string; accent?: string; neutral?: BrandNeutralHint };
  hasLogo: boolean;
  constraints?: string[];
}

export function toBrandCapsule(profile: BrandProfile): BrandCapsule {
  const voiceParts = [profile.voice, profile.positioning].filter(
    (part): part is string => Boolean(part),
  );
  return {
    brand: profile.name,
    business: profile.industry,
    verticals: profile.industryVerticals,
    offerings: profile.offerings,
    audience: profile.audience,
    differentiator: profile.differentiator ?? profile.positioning,
    voice: voiceParts.length > 0 ? voiceParts.join(", ") : undefined,
    goal: profile.desiredAction,
    color_preference: profile.colorPreference,
    visual_direction: profile.styleSignals,
    palette: profile.palette
      ? {
          primary: profile.palette.primary,
          accent: profile.palette.accent,
          neutral: profile.palette.neutralHint,
        }
      : undefined,
    hasLogo: Boolean(profile.logo),
    constraints: profile.constraints,
  };
}

/** True if a capsule has enough content to be worth sending to the model at all. */
export function isBrandCapsuleMeaningful(capsule: BrandCapsule): boolean {
  return Boolean(
      capsule.brand ||
      capsule.business ||
      (capsule.verticals && capsule.verticals.length > 0) ||
      capsule.offerings ||
      capsule.audience ||
      capsule.differentiator ||
      capsule.voice ||
      capsule.goal ||
      capsule.color_preference ||
      (capsule.visual_direction && capsule.visual_direction.length > 0) ||
      capsule.palette ||
      capsule.hasLogo,
  );
}
