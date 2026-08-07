import { describe, expect, it } from "vitest";
import { createEmptySite, findNode, walkNodes } from "./factory";
import type { SiteNode } from "./document";

describe("createEmptySite", () => {
  it("creates a site with one empty home page", () => {
    const site = createEmptySite("site-1");
    expect(site.id).toBe("site-1");
    expect(site.pages).toHaveLength(1);
    expect(site.pages[0]?.path).toBe("/");
    expect(site.pages[0]?.sections).toEqual([]);
  });
});

describe("walkNodes / findNode", () => {
  const tree: SiteNode[] = [
    {
      id: "hero",
      type: "section",
      children: [{ id: "hero-heading", type: "heading" }],
    },
    { id: "footer", type: "section" },
  ];

  it("visits every descendant node", () => {
    const seen: string[] = [];
    walkNodes(tree, (node) => seen.push(node.id));
    expect(seen).toEqual(["hero", "hero-heading", "footer"]);
  });

  it("finds a nested node by id", () => {
    const page = { id: "p", path: "/", sections: tree };
    expect(findNode(page, "hero-heading")?.type).toBe("heading");
    expect(findNode(page, "missing")).toBeUndefined();
  });
});
