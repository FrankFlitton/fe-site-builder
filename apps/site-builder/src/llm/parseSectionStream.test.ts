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
    const full = '[{"kind":"message","text":"done"}]';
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
    expect(found).toEqual({ kind: "message", text: "done" });
  });
});

describe("extractNextStreamItem", () => {
  it("extracts a valid section item", () => {
    const buffer = JSON.stringify({
      kind: "section",
      node: { id: "hero", type: "section" },
    });
    const result = extractNextStreamItem(buffer);
    expect(result?.item).toEqual({
      kind: "section",
      node: { id: "hero", type: "section" },
    });
  });

  it("extracts a valid message item with an optional title", () => {
    const buffer = JSON.stringify({
      kind: "message",
      text: "Built it.",
      title: "My Site",
    });
    expect(extractNextStreamItem(buffer)?.item).toEqual({
      kind: "message",
      text: "Built it.",
      title: "My Site",
    });
  });

  it("returns null when no complete object is present yet", () => {
    expect(extractNextStreamItem('{"kind":"secti')).toBeNull();
  });

  it("throws when the object is neither a section nor a message", () => {
    expect(() => extractNextStreamItem(JSON.stringify({ kind: "unknown" }))).toThrow(
      "neither",
    );
  });

  it("throws when a section item's node fails schema validation", () => {
    expect(() =>
      extractNextStreamItem(JSON.stringify({ kind: "section", node: { id: "only-id" } })),
    ).toThrow("neither");
  });
});
