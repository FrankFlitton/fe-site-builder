/** Suggestions only, not an enforced enum — the model writes free-text voice descriptions. */
export const BRAND_VOICE_SUGGESTIONS = ["warm", "confident", "playful", "refined", "direct"] as const;
export type BrandNeutralHint = "warm" | "cool" | "neutral";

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
  audience?: string;
  positioning?: string;
  /** Free text, e.g. "warm, confident, a little playful" — not a fixed enum. */
  voice?: string;
  desiredAction?: string;
  /** Base64 data URL — fine for this frontend-only demo, no asset storage. */
  logo?: string;
  palette?: BrandPalette;
  styleSignals?: string[];
  constraints?: string[];
}

/** The compact projection of a BrandProfile sent to the model every turn. */
export interface BrandCapsule {
  brand?: string;
  business?: string;
  voice?: string;
  goal?: string;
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
    voice: voiceParts.length > 0 ? voiceParts.join(", ") : undefined,
    goal: profile.desiredAction,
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
      capsule.voice ||
      capsule.goal ||
      (capsule.visual_direction && capsule.visual_direction.length > 0) ||
      capsule.palette ||
      capsule.hasLogo,
  );
}
