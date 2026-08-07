import { describe, expect, it } from "vitest";
import { isSiteNode, isSiteNodeArray } from "./validate";

describe("isSiteNode", () => {
  it("accepts a minimal valid node", () => {
    expect(isSiteNode({ id: "hero", type: "section" })).toBe(true);
  });

  it("accepts a node with props, theme, and children", () => {
    expect(
      isSiteNode({
        id: "hero",
        type: "section",
        theme: { palette: "accent" },
        props: { text: "Hi" },
        children: [{ id: "hero-h", type: "heading", props: { text: "Hi" } }],
      }),
    ).toBe(true);
  });

  it("rejects non-objects", () => {
    expect(isSiteNode(null)).toBe(false);
    expect(isSiteNode("hero")).toBe(false);
    expect(isSiteNode(42)).toBe(false);
  });

  it("rejects a node missing id or type", () => {
    expect(isSiteNode({ type: "section" })).toBe(false);
    expect(isSiteNode({ id: "hero" })).toBe(false);
  });

  it("rejects a node with an invalid nested child", () => {
    expect(
      isSiteNode({
        id: "hero",
        type: "section",
        children: [{ id: "bad-child" }],
      }),
    ).toBe(false);
  });
});

describe("isSiteNodeArray", () => {
  it("accepts an array of valid nodes, including empty", () => {
    expect(isSiteNodeArray([])).toBe(true);
    expect(isSiteNodeArray([{ id: "a", type: "section" }])).toBe(true);
  });

  it("rejects a non-array or an array with an invalid entry", () => {
    expect(isSiteNodeArray("not an array")).toBe(false);
    expect(isSiteNodeArray([{ id: "a", type: "section" }, { id: "bad" }])).toBe(false);
  });
});
