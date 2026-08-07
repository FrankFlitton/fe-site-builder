import type { SiteTheme } from "@fe-site-builder/schema";
import type { CSSProperties } from "react";

/** Resolved theme colors become real CSS custom properties (not enum lookups). */
export function themeToCssVars(theme: SiteTheme): CSSProperties {
  return {
    "--color-canvas": theme.color.canvas,
    "--color-surface-default": theme.color.surfaceDefault,
    "--color-surface-subdued": theme.color.surfaceSubdued,
    "--color-surface-strong": theme.color.surfaceStrong,
    "--color-content-primary": theme.color.contentPrimary,
    "--color-content-secondary": theme.color.contentSecondary,
    "--color-content-inverse": theme.color.contentInverse,
    "--color-action-primary": theme.color.actionPrimary,
    "--color-action-primary-text": theme.color.actionPrimaryText,
    "--color-action-secondary": theme.color.actionSecondary,
  } as CSSProperties;
}

/** The remaining theme fields stay enum-driven data attributes for the stylesheet to key off. */
export function themeToDataAttrs(theme: SiteTheme) {
  return {
    "data-typography": theme.typography,
    "data-space": theme.space,
    "data-radius": theme.shape.radius,
    "data-border": theme.shape.border,
    "data-image-treatment": theme.imageTreatment,
    "data-motion": theme.motion,
  };
}
