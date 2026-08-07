import { describe, expect, it } from "vitest";
import type { SectionNode } from "@fe-site-builder/schema";
import { toggleMarkdownMark } from "./SectionEditorOverlay";
import { bestIntersectingSection, rectIntersectionArea } from "./selection";

const section = (id: string): SectionNode => ({
  id,
  kind: "hero",
  variant: "centered-poster",
  content: {},
});

describe("selection helpers", () => {
  it("finds overlap and picks the section with the greatest dragged area", () => {
    expect(rectIntersectionArea({ left: 0, top: 0, right: 10, bottom: 10 }, { left: 8, top: 8, right: 20, bottom: 20 })).toBe(4);
    const first = section("first");
    const second = section("second");
    const match = bestIntersectingSection(
      { left: 5, top: 0, right: 25, bottom: 10 },
      [first, second],
      (candidate) => candidate.id === "first"
        ? { left: 0, top: 0, right: 12, bottom: 10 }
        : { left: 12, top: 0, right: 30, bottom: 10 },
    );
    expect(match?.id).toBe("second");
  });

  it("wraps and unwraps a selected string range with markdown emphasis", () => {
    expect(toggleMarkdownMark("Hello world", 6, 11, "bold")).toBe("Hello **world**");
    expect(toggleMarkdownMark("Hello **world**", 8, 13, "bold")).toBe("Hello world");
    expect(toggleMarkdownMark("Hello world", 6, 11, "italic")).toBe("Hello _world_");
  });
});
