import { describe, expect, it } from "vitest";
import { createEmptySite, findSection } from "./factory";
import type { SectionNode } from "./document";

describe("createEmptySite", () => {
  it("creates a site with one empty home page and a default theme", () => {
    const site = createEmptySite("site-1");
    expect(site.id).toBe("site-1");
    expect(site.pages).toHaveLength(1);
    expect(site.pages[0]?.path).toBe("/");
    expect(site.pages[0]?.sections).toEqual([]);
    expect(site.theme.id).toBe("modern-service");
  });
});

describe("findSection", () => {
  const sections: SectionNode[] = [
    { id: "hero", kind: "hero", variant: "centered-poster", content: { headline: "Hi" } },
    { id: "footer", kind: "footer", variant: "simple", content: { companyName: "Acme" } },
  ];
  const page = { id: "p", path: "/", sections };

  it("finds a top-level section by id", () => {
    expect(findSection(page, "hero")?.kind).toBe("hero");
  });

  it("returns undefined for an unknown id", () => {
    expect(findSection(page, "missing")).toBeUndefined();
  });
});
