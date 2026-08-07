import { describe, expect, it } from "vitest";
import { mkdtemp, readFile, writeFile, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { AgenticProjectService, validateStaticProject, ProjectValidationError } from "./index";
import { SiteBuilderStorage } from "@fe-site-builder/storage";

describe("validateStaticProject", () => {
  it("rejects agent scripts", async () => {
    const root = await mkdtemp(join(tmpdir(), "agentic-"));
    await mkdir(join(root, "pages"));
    await writeFile(join(root, "manifest.json"), JSON.stringify({ version: 1, name: "Acme", entryPageId: "home", pages: [{ id: "home", path: "/", title: "Home", file: "pages/home.html" }] }));
    await writeFile(join(root, "pages/home.html"), '<main data-builder-id="hero"><script>alert(1)</script></main>');
    await expect(validateStaticProject(root)).rejects.toBeInstanceOf(ProjectValidationError);
  });
});

describe("flow-layout editing", () => {
  it("persists a move as a new revision", async () => {
    const root = await mkdtemp(join(tmpdir(), "agentic-move-"));
    const storage = new SiteBuilderStorage();
    storage.createChat({ id: "chat", title: "Acme" });
    const service = new AgenticProjectService(root, storage);
    await service.seed("chat", { version: 1, name: "Acme", entryPageId: "home", pages: [{ id: "home", path: "/", title: "Home", file: "pages/home.html" }] }, {
      "pages/home.html": '<!doctype html><html><body><main data-builder-id="list" data-builder-dropzone><p data-builder-id="one">One</p><p data-builder-id="two">Two</p></main></body></html>',
    });
    const revision = await service.applyEditorCommand("chat", 1, "home", { type: "move", ids: ["two"], targetId: "one", position: "before" });
    expect(revision.revision).toBe(2);
    const result = await readFile(join(service.revisionDirectory("chat", 2), "pages/home.html"), "utf8");
    expect(result.indexOf("Two")).toBeLessThan(result.indexOf("One"));
    storage.close();
  });
});
