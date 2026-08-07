import { describe, expect, it } from "vitest";
import { mkdtemp, writeFile, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { validateStaticProject, ProjectValidationError } from "./index";

describe("validateStaticProject", () => {
  it("rejects agent scripts", async () => {
    const root = await mkdtemp(join(tmpdir(), "agentic-"));
    await mkdir(join(root, "pages"));
    await writeFile(join(root, "manifest.json"), JSON.stringify({ version: 1, name: "Acme", entryPageId: "home", pages: [{ id: "home", path: "/", title: "Home", file: "pages/home.html" }] }));
    await writeFile(join(root, "pages/home.html"), '<main data-builder-id="hero"><script>alert(1)</script></main>');
    await expect(validateStaticProject(root)).rejects.toBeInstanceOf(ProjectValidationError);
  });
});
