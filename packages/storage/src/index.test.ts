import { describe, expect, it } from "vitest";
import { SiteBuilderStorage, RevisionConflictError } from "./index";

const manifest = { version: 1 as const, name: "Acme", entryPageId: "home", pages: [{ id: "home", path: "/", title: "Home", file: "pages/home.html" as const }] };

describe("SiteBuilderStorage", () => {
  it("persists a promoted revision and rejects stale edits", () => {
    const storage = new SiteBuilderStorage();
    storage.createChat({ id: "chat", title: "Acme" });
    storage.promoteRevision({ chatId: "chat", revision: 1, manifest, hash: "hash", source: "seed", createdAt: "2026-01-01T00:00:00.000Z" }, 0);
    expect(storage.getChat("chat")?.agentic?.activeRevision).toBe(1);
    expect(() => storage.promoteRevision({ chatId: "chat", revision: 2, manifest, hash: "hash2", source: "editor", createdAt: "2026-01-01T00:00:00.000Z" }, 0)).toThrow(RevisionConflictError);
    storage.close();
  });

  it("persists canonical business context separately from an individual chat", () => {
    const storage = new SiteBuilderStorage();
    storage.saveBusinessContext({ name: "Ember", industry: "Coffee", audience: "Remote workers" });
    expect(storage.getBusinessContext()).toMatchObject({ name: "Ember", industry: "Coffee", audience: "Remote workers" });
    storage.close();
  });

  it("renames a persisted chat", () => {
    const storage = new SiteBuilderStorage();
    storage.createChat({ id: "chat", title: "Untitled site" });
    storage.renameChat("chat", "Maya's Mother’s Day flowers");
    expect(storage.getChat("chat")?.title).toBe("Maya's Mother’s Day flowers");
    storage.close();
  });
});
