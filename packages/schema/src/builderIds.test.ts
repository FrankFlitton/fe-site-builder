import { describe, expect, it } from "vitest";
import { BUILDER_ID_PATTERN, builderIdHash, EDITABLE_ELEMENT_SELECTOR } from "./builderIds";

describe("builderIdHash", () => {
  it("is deterministic for the same input", () => {
    expect(builderIdHash("page:main:0/section:1")).toBe(builderIdHash("page:main:0/section:1"));
  });

  it("differs for different input", () => {
    expect(builderIdHash("page:main:0/section:1")).not.toBe(builderIdHash("page:main:0/section:2"));
  });

  it("produces a lowercase base-36 string, matching what agentic-engine and preview-runtime derive independently", () => {
    expect(builderIdHash("home:main:0/section:0")).toMatch(/^[0-9a-z]+$/);
  });
});

describe("BUILDER_ID_PATTERN", () => {
  it("accepts opaque alphanumeric/dash/underscore ids", () => {
    expect(BUILDER_ID_PATTERN.test("builder-1a2b3c")).toBe(true);
    expect(BUILDER_ID_PATTERN.test("hero")).toBe(true);
  });

  it("rejects ids with unsafe characters", () => {
    expect(BUILDER_ID_PATTERN.test("<script>")).toBe(false);
    expect(BUILDER_ID_PATTERN.test("has space")).toBe(false);
  });
});

describe("EDITABLE_ELEMENT_SELECTOR", () => {
  it("is a non-empty CSS selector list", () => {
    expect(EDITABLE_ELEMENT_SELECTOR.length).toBeGreaterThan(0);
    expect(EDITABLE_ELEMENT_SELECTOR.split(",").every((part) => part.trim().length > 0)).toBe(true);
  });
});
