import { describe, expect, it } from "vitest";
import { extractNextJsonObject, extractNextStreamItem } from "./parseSectionStream";

describe("extractNextJsonObject", () => {
  it("returns null when there is no object yet", () => {
    expect(extractNextJsonObject("")).toBeNull();
    expect(extractNextJsonObject("  [")).toBeNull();
    expect(extractNextJsonObject('  [{"a": 1')).toBeNull();
  });

  it("extracts a complete object and reports how much was consumed", () => {
    const buffer = '{"a":1}';
    const result = extractNextJsonObject(buffer);
    expect(result).toEqual({ value: { a: 1 }, consumed: buffer.length });
  });

  it("skips leading whitespace and array/comma punctuation", () => {
    const buffer = '  [ , \n {"a":1}';
    const result = extractNextJsonObject(buffer);
    expect(result?.value).toEqual({ a: 1 });
  });

  it("does not get confused by braces inside string values", () => {
    const buffer = '{"text":"has a { brace } inside"}';
    const result = extractNextJsonObject(buffer);
    expect(result?.value).toEqual({ text: "has a { brace } inside" });
    expect(result?.consumed).toBe(buffer.length);
  });

  it("handles escaped quotes inside strings without miscounting", () => {
    const buffer = '{"text":"she said \\"hi { there\\""}';
    const result = extractNextJsonObject(buffer);
    expect(result?.value).toEqual({ text: 'she said "hi { there"' });
  });

  it("only consumes the first object, leaving the rest in the buffer", () => {
    const buffer = '{"a":1}{"b":2}';
    const result = extractNextJsonObject(buffer)!;
    expect(result.value).toEqual({ a: 1 });
    const rest = buffer.slice(result.consumed);
    expect(extractNextJsonObject(rest)?.value).toEqual({ b: 2 });
  });

  it("supports incremental extraction as chunks accumulate", () => {
    const full = '[{"type":"message","text":"done"}]';
    let buffer = "";
    let found: unknown = null;
    for (const ch of full) {
      buffer += ch;
      const result = extractNextJsonObject(buffer);
      if (result) {
        found = result.value;
        buffer = buffer.slice(result.consumed);
      }
    }
    expect(found).toEqual({ type: "message", text: "done" });
  });
});

const validSection = {
  type: "section",
  node: { id: "hero", kind: "hero", variant: "centered-poster", content: { headline: "Hi" } },
};

describe("extractNextStreamItem", () => {
  it("extracts a valid section item", () => {
    const buffer = JSON.stringify(validSection);
    expect(extractNextStreamItem(buffer)?.item).toEqual(validSection);
  });

  it("extracts a valid message item with an optional title", () => {
    const buffer = JSON.stringify({
      type: "message",
      text: "Built it.",
      title: "My Site",
    });
    expect(extractNextStreamItem(buffer)?.item).toEqual({
      type: "message",
      text: "Built it.",
      title: "My Site",
    });
  });

  it("extracts a valid message item with follow-up suggestions", () => {
    const buffer = JSON.stringify({
      type: "message",
      text: "Built it.",
      suggestions: ["Add a pricing section", "Try a bolder color palette"],
    });
    expect(extractNextStreamItem(buffer)?.item).toEqual({
      type: "message",
      text: "Built it.",
      suggestions: ["Add a pricing section", "Try a bolder color palette"],
    });
  });

  it("rejects a message item whose suggestions aren't an array of strings", () => {
    expect(() =>
      extractNextStreamItem(JSON.stringify({ type: "message", text: "Built it.", suggestions: "not an array" })),
    ).toThrow("not a");
    expect(() =>
      extractNextStreamItem(JSON.stringify({ type: "message", text: "Built it.", suggestions: [1, 2] })),
    ).toThrow("not a");
  });

  it("extracts a valid brand item with only some fields set", () => {
    const buffer = JSON.stringify({
      type: "brand",
      profile: { name: "Fresh Roast", industry: "coffee shop" },
    });
    expect(extractNextStreamItem(buffer)?.item).toEqual({
      type: "brand",
      profile: { name: "Fresh Roast", industry: "coffee shop" },
    });
  });

  it("extracts a brand item with a palette", () => {
    const buffer = JSON.stringify({
      type: "brand",
      profile: { palette: { primary: "#2563eb" } },
    });
    const result = extractNextStreamItem(buffer);
    expect(result?.item.type).toBe("brand");
  });

  it("accepts expanded onboarding profile fields", () => {
    const result = extractNextStreamItem(JSON.stringify({
      type: "brand",
      profile: {
        industryVerticals: ["coffee", "hospitality"],
        offerings: "coffee subscriptions",
        differentiator: "direct-trade roasting",
        colorPreference: "forest green",
        styleSignals: ["editorial", "warm"],
      },
    }));
    expect(result?.item.type).toBe("brand");
  });

  it("returns null when no complete object is present yet", () => {
    expect(extractNextStreamItem('{"type":"secti')).toBeNull();
  });

  it("throws when the object matches none of the known item types", () => {
    expect(() => extractNextStreamItem(JSON.stringify({ type: "unknown" }))).toThrow(
      "not a",
    );
  });

  it("throws when a section item's node fails schema validation", () => {
    expect(() =>
      extractNextStreamItem(JSON.stringify({ type: "section", node: { id: "only-id" } })),
    ).toThrow("not a");
  });

  it("throws when a brand item's profile has a field of the wrong type", () => {
    expect(() =>
      extractNextStreamItem(JSON.stringify({ type: "brand", profile: { name: 5 } })),
    ).toThrow("not a");
  });
});
