import type { SiteDocument, SiteNode, SitePage } from "./document";
import { DEFAULT_THEME } from "./theme";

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
    theme: { ...DEFAULT_THEME },
    pages: [createEmptyPage()],
  };
}

/** Depth-first walk over a node and its descendants. */
export function walkNodes(
  nodes: SiteNode[],
  visit: (node: SiteNode) => void,
): void {
  for (const node of nodes) {
    visit(node);
    if (node.children) walkNodes(node.children, visit);
  }
}

/** Finds the first node matching `id` anywhere within a page's sections. */
export function findNode(page: SitePage, id: string): SiteNode | undefined {
  let found: SiteNode | undefined;
  walkNodes(page.sections, (node) => {
    if (node.id === id) found = node;
  });
  return found;
}
