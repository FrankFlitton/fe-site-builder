import { describe, expect, it } from "vitest";
import { campaignInstruction, emptyBrief } from "./marketingBrief";

describe("emptyBrief", () => {
  it("creates a brief of the given type with empty fields", () => {
    expect(emptyBrief("Promotion")).toEqual({ type: "Promotion", goal: "", item: "", audience: "", timing: "" });
  });
});

describe("campaignInstruction", () => {
  it("returns an empty string for no brief", () => {
    expect(campaignInstruction(null)).toBe("");
  });

  it("uses 'an' before a vowel-leading campaign type", () => {
    expect(campaignInstruction(emptyBrief("Event"))).toContain("Create an event landing page");
  });

  it("uses 'a' before a consonant-leading campaign type", () => {
    expect(campaignInstruction(emptyBrief("Promotion"))).toContain("Create a promotion landing page");
  });

  it("includes only the filled-in detail fields", () => {
    const instruction = campaignInstruction({ type: "Launch", goal: "sell out the tasting menu", item: "", audience: "regulars", timing: "" });
    expect(instruction).toContain("The goal is to sell out the tasting menu.");
    expect(instruction).toContain("Speak to regulars.");
    expect(instruction).not.toContain("Feature");
    expect(instruction).not.toContain("Timing or deadline");
  });
});
