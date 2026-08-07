import type { SectionNode, SiteDocument, SitePage } from "./document";
import { createSiteTheme } from "./theme";

export function createNodeId(prefix: string): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 9)}`;
}

export function createEmptyPage(overrides: Partial<SitePage> = {}): SitePage {
  return {
    id: createNodeId("page"),
    path: "/",
    title: "Home",
    sections: [],
    ...overrides,
  };
}

export function createEmptySite(id: string = createNodeId("site")): SiteDocument {
  return {
    id,
    theme: createSiteTheme(),
    pages: [createEmptyPage()],
  };
}

/** Finds a top-level section by id — sections are the addressable/editable unit. */
export function findSection(page: SitePage, id: string): SectionNode | undefined {
  return page.sections.find((section) => section.id === id);
}
