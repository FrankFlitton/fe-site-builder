import { describe, expect, it } from "vitest";
import { formatToolDuration } from "./format";

describe("formatToolDuration", () => {
  it("shows sub-second durations as <1s", () => {
    expect(formatToolDuration(500)).toBe("<1s");
  });

  it("shows one decimal place under 10 seconds", () => {
    expect(formatToolDuration(4_200)).toBe("4.2s");
  });

  it("shows whole seconds under a minute", () => {
    expect(formatToolDuration(45_000)).toBe("45s");
  });

  it("shows minutes and seconds at or above a minute", () => {
    expect(formatToolDuration(125_000)).toBe("2m 5s");
  });
});
