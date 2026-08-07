import type { ThemeOverride } from "./theme";

/** Arbitrary markup/styles for cases the node schema can't express cleanly. */
export interface EscapeHatch {
  html?: string;
  css?: string;
}

/**
 * A single node in the page tree. Sections are just nodes with type
 * "section" at the top of a page's children — there is no separate
 * section type, so the renderer and patch operations only need to
 * walk one kind of node.
 */
export interface SiteNode {
  id: string;
  type: string;
  props?: Record<string, unknown>;
  theme?: ThemeOverride;
  children?: SiteNode[];
  escape?: EscapeHatch;
}

export interface SitePage {
  id: string;
  path: string;
  title?: string;
  theme?: ThemeOverride;
  sections: SiteNode[];
}

export interface SiteResources {
  fonts?: string[];
  icons?: string[];
  stylesheets?: string[];
}

export interface SiteDocument {
  id: string;
  theme: ThemeOverride;
  resources?: SiteResources;
  pages: SitePage[];
}
