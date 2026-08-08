import { describe, expect, it } from "vitest";
import { isAgenticManifest, isEditorCommand, isPreviewRuntimeEvent } from "./agentic";

describe("agentic contracts", () => {
  it("accepts a minimal multi-page manifest", () => {
    expect(isAgenticManifest({ version: 1, name: "Acme", entryPageId: "home", pages: [
      { id: "home", path: "/", title: "Home", file: "pages/home.html" },
      { id: "about", path: "/about", title: "About", file: "pages/about.html" },
    ] })).toBe(true);
  });

  it("rejects path traversal and malformed runtime messages", () => {
    expect(isAgenticManifest({ version: 1, name: "Acme", entryPageId: "home", pages: [
      { id: "home", path: "/", title: "Home", file: "pages/../secret.html" },
    ] })).toBe(false);
    expect(isPreviewRuntimeEvent({ type: "sitebuilder:move", ids: ["a"], targetId: "b", position: "top" })).toBe(false);
    expect(isPreviewRuntimeEvent({ type: "sitebuilder:escape" })).toBe(true);
    expect(isEditorCommand({ type: "set-html", id: "headline", html: "Hello <strong>there</strong>" })).toBe(true);
    expect(isEditorCommand({ type: "set-image", id: "photo", src: 4 })).toBe(false);
  });
});
