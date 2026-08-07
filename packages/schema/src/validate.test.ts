import { describe, expect, it } from "vitest";
import { hasUniqueIds, isSectionNode, isSectionNodeArray } from "./validate";
import type { SectionNode } from "./document";

const validHero: SectionNode = {
  id: "hero",
  kind: "hero",
  variant: "centered-poster",
  content: { headline: "Fresh Roast Coffee Co.", subhead: "Small-batch beans" },
};

describe("isSectionNode", () => {
  it("accepts a valid node with only required fields", () => {
    expect(
      isSectionNode({ id: "hero", kind: "hero", variant: "centered-poster", content: { headline: "Hi" } }),
    ).toBe(true);
  });

  it("accepts a valid node with optional fields and theme override", () => {
    expect(isSectionNode({ ...validHero, theme: { color: { actionPrimary: "#fff" } } })).toBe(true);
  });

  it("rejects non-objects", () => {
    expect(isSectionNode(null)).toBe(false);
    expect(isSectionNode("hero")).toBe(false);
  });

  it("rejects an unknown kind/variant combination", () => {
    expect(
      isSectionNode({ id: "x", kind: "hero", variant: "not-a-real-variant", content: {} }),
    ).toBe(false);
    expect(
      isSectionNode({ id: "x", kind: "not-a-real-kind", variant: "simple", content: {} }),
    ).toBe(false);
  });

  it("rejects a node missing a required field", () => {
    expect(
      isSectionNode({ id: "hero", kind: "hero", variant: "centered-poster", content: {} }),
    ).toBe(false);
  });

  it("rejects a node with a field of the wrong type", () => {
    expect(
      isSectionNode({
        id: "hero",
        kind: "hero",
        variant: "centered-poster",
        content: { headline: 42 },
      }),
    ).toBe(false);
  });

  it("rejects unknown content keys not in the variant's field spec", () => {
    expect(
      isSectionNode({
        id: "hero",
        kind: "hero",
        variant: "centered-poster",
        content: { headline: "Hi", madeUpField: "nope" },
      }),
    ).toBe(false);
  });

  it("validates list fields and their items", () => {
    expect(
      isSectionNode({
        id: "services",
        kind: "services",
        variant: "icon-grid",
        content: { items: [{ title: "Fast", description: "Very fast" }] },
      }),
    ).toBe(true);
    expect(
      isSectionNode({
        id: "services",
        kind: "services",
        variant: "icon-grid",
        content: { items: [{ title: 5 }] },
      }),
    ).toBe(false);
  });

  it("validates image fields including stock-photo credit", () => {
    expect(
      isSectionNode({
        id: "hero",
        kind: "hero",
        variant: "split-image",
        content: {
          headline: "Hi",
          image: {
            src: "https://images.pexels.com/x",
            alt: "A florist studio",
            stockPhotoId: "pexels:abc",
            credit: {
              provider: "Pexels",
              photographerName: "Ada",
              photographerUrl: "https://www.pexels.com/@ada",
              providerUrl: "https://www.pexels.com/photo/abc",
            },
          },
        },
      }),
    ).toBe(true);
  });

  it("accepts an image whose credit has the wrong shape rather than invalidating the whole node", () => {
    // A model that gets attribution slightly wrong (renamed/missing fields)
    // shouldn't lose an otherwise-valid section over it — see sections.tsx's
    // completeCredit(), which is what actually decides whether to render it.
    expect(
      isSectionNode({
        id: "hero",
        kind: "hero",
        variant: "split-image",
        content: {
          headline: "Hi",
          image: {
            src: "https://images.example.com/x",
            alt: "A florist studio",
            credit: { name: "Ada", platform: "Example" },
          },
        },
      }),
    ).toBe(true);
  });
});

describe("isSectionNodeArray", () => {
  it("accepts an array of valid nodes, including empty", () => {
    expect(isSectionNodeArray([])).toBe(true);
    expect(isSectionNodeArray([validHero])).toBe(true);
  });

  it("rejects a non-array or an array with an invalid entry", () => {
    expect(isSectionNodeArray("not an array")).toBe(false);
    expect(isSectionNodeArray([validHero, { id: "bad" }])).toBe(false);
  });
});

describe("hasUniqueIds", () => {
  it("accepts sections with distinct ids", () => {
    expect(hasUniqueIds([validHero, { ...validHero, id: "hero-2" }])).toBe(true);
  });

  it("rejects duplicate ids", () => {
    expect(hasUniqueIds([validHero, { ...validHero }])).toBe(false);
  });
});
