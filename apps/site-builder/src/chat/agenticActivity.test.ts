import { describe, expect, it } from "vitest";
import { agenticActivityDetail, agenticActivityLabel, agenticRevisionFromEvent, agenticTitleFromPrompt, withPromotedRevision } from "./agenticActivity";

describe("agenticActivityLabel", () => {
  it("uses the first non-empty line", () => {
    expect(agenticActivityLabel("\n  Reading manifest.json\nmore detail")).toBe("Reading manifest.json");
  });

  it("truncates long lines", () => {
    const long = "x".repeat(150);
    expect(agenticActivityLabel(long)).toHaveLength(98);
    expect(agenticActivityLabel(long).endsWith("…")).toBe(true);
  });
});

describe("agenticActivityDetail", () => {
  it("returns undefined for undefined input", () => {
    expect(agenticActivityDetail(undefined)).toBeUndefined();
  });

  it("pretty-prints JSON-serializable input", () => {
    expect(agenticActivityDetail({ a: 1 })).toBe(JSON.stringify({ a: 1 }, null, 2));
  });

  it("truncates very large output", () => {
    const detail = agenticActivityDetail({ text: "x".repeat(3_000) });
    expect(detail?.length).toBe(1_998);
    expect(detail?.endsWith("…")).toBe(true);
  });
});

describe("agenticTitleFromPrompt", () => {
  it("extracts a subject after 'for'", () => {
    expect(agenticTitleFromPrompt("Build a landing page for a cozy coffee shop")).toBe("cozy coffee shop");
  });

  it("strips a leading article and trailing punctuation", () => {
    expect(agenticTitleFromPrompt("an artisan bakery.")).toBe("artisan bakery");
  });

  it("falls back to a default title for empty input", () => {
    expect(agenticTitleFromPrompt("")).toBe("Untitled site");
  });

  it("strips node references embedded in a select-mode prompt", () => {
    expect(agenticTitleFromPrompt("for :node[Hero]{name=abc} a bakery")).toBe("bakery");
  });

  it("ignores a 'for' clause in a later sentence, using the first sentence's subject instead", () => {
    // This is the exact onboarding boilerplate (initialSitePrompt) when the
    // business name was skipped — its own "for" belongs to a different
    // clause ("...business profile for the copy, visual direction...") and
    // must not be mistaken for the site's subject.
    expect(agenticTitleFromPrompt(
      "Create a complete, polished first website. Use the approved shared business profile for the copy, visual direction, and calls to action. Make thoughtful choices where details are still open.",
    )).toBe("Create a complete, polished first website");
  });
});

describe("agenticRevisionFromEvent", () => {
  const validManifest = { version: 1, name: "Acme", entryPageId: "home", pages: [{ id: "home", path: "/", title: "Home", file: "pages/home.html" }] };

  it("accepts a well-shaped revision event", () => {
    const revision = { chatId: "chat-1", revision: 1, manifest: validManifest, hash: "abc", createdAt: "2024-01-01", source: "agent" };
    expect(agenticRevisionFromEvent(revision)).toEqual(revision);
  });

  it("rejects a malformed revision event", () => {
    expect(agenticRevisionFromEvent({ chatId: "chat-1" })).toBeUndefined();
    expect(agenticRevisionFromEvent(null)).toBeUndefined();
    expect(agenticRevisionFromEvent("not an object")).toBeUndefined();
  });

  it("accepts a well-shaped changedElementIds map", () => {
    const revision = { chatId: "chat-1", revision: 1, manifest: validManifest, hash: "abc", createdAt: "2024-01-01", source: "agent", changedElementIds: { home: ["builder-1", "builder-2"] } };
    expect(agenticRevisionFromEvent(revision)?.changedElementIds).toEqual({ home: ["builder-1", "builder-2"] });
  });

  it("drops a malformed changedElementIds field without rejecting the whole revision", () => {
    const revision = { chatId: "chat-1", revision: 1, manifest: validManifest, hash: "abc", createdAt: "2024-01-01", source: "agent", changedElementIds: { home: [1, 2] } };
    const parsed = agenticRevisionFromEvent(revision);
    expect(parsed).toBeDefined();
    expect(parsed?.changedElementIds).toBeUndefined();
  });
});

describe("withPromotedRevision", () => {
  const manifest = { version: 1 as const, name: "Acme", entryPageId: "home", pages: [{ id: "home", path: "/", title: "Home", file: "pages/home.html" as const }] };
  const revision = (n: number) => ({ chatId: "chat-1", revision: n, manifest, hash: `hash-${n}`, createdAt: "2024-01-01", source: "agent" as const });

  it("starts a fresh artifact when there is none yet", () => {
    expect(withPromotedRevision(undefined, revision(1))).toEqual({ activeRevision: 1, revisions: [revision(1)] });
  });

  it("replaces an existing entry for the same revision number and keeps revisions sorted", () => {
    const existing = { activeRevision: 1, revisions: [revision(1)] };
    const updated = withPromotedRevision(existing, { ...revision(1), hash: "hash-1-updated" });
    expect(updated.revisions).toHaveLength(1);
    expect(updated.revisions[0].hash).toBe("hash-1-updated");
  });

  it("appends a new revision in sorted order", () => {
    const existing = { activeRevision: 2, revisions: [revision(2), revision(1)] };
    const updated = withPromotedRevision(existing, revision(3));
    expect(updated.activeRevision).toBe(3);
    expect(updated.revisions.map((item) => item.revision)).toEqual([1, 2, 3]);
  });
});
