import type { SectionThemeOverride, SiteTheme } from "./theme";
import type { LucideIconName } from "./icons";

export type SectionKind =
  | "site-header"
  | "hero"
  | "social-proof"
  | "services"
  | "testimonials"
  | "cta"
  | "footer";

export interface ContentImage {
  src: string;
  alt: string;
  /** Present only for images returned by the stock-photo tool. */
  stockPhotoId?: string;
  /**
   * Best-effort attribution. Fields are individually optional — a model
   * that gets the credit shape slightly wrong (missing/renamed a field)
   * shouldn't invalidate the whole image, just lose the credit line. The
   * renderer only shows a credit when every field it needs is present.
   */
  credit?: {
    provider?: string;
    photographerName?: string;
    photographerUrl?: string;
    providerUrl?: string;
  };
}

export interface ContentListItem {
  title?: string;
  description?: string;
  quote?: string;
  author?: string;
  role?: string;
  value?: string;
  label?: string;
  /** Optional per-item image, used by image-led layouts such as bento grids. */
  image?: ContentImage;
  /** A name from the supported Lucide icon catalog. */
  icon?: LucideIconName;
}

export type ContentValue = string | string[] | ContentImage | ContentListItem[];

/**
 * A single top-level page section: a `kind` (from SectionKind), a `variant`
 * (validated against the registry for that kind, see registry.ts), and
 * `content` — a flat field/value map whose allowed keys are defined by the
 * variant, not an arbitrary nested node tree. A section is the addressable/
 * editable unit for selection and patching.
 */
export interface SectionNode {
  id: string;
  kind: SectionKind;
  variant: string;
  content: Record<string, ContentValue>;
  theme?: SectionThemeOverride;
}

export interface SitePage {
  id: string;
  path: string;
  title?: string;
  theme?: SectionThemeOverride;
  sections: SectionNode[];
}

export interface SiteDocument {
  id: string;
  /** The LLM-selected base family for the whole page. */
  theme: SiteTheme;
  /** Explicit global visual adjustments, resolved after the brand palette. */
  themeOverride?: SectionThemeOverride;
  pages: SitePage[];
}
