import { describe, expect, it, vi } from "vitest";
import { mkdtemp, readFile, writeFile, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { AgenticProjectService, validateStaticProject, ProjectValidationError, ClaudeAgentRunner, checkPageContent } from "./index";
import { SiteBuilderStorage } from "@fe-site-builder/storage";

const sdkMock = vi.hoisted(() => ({
  query: vi.fn(),
  createSdkMcpServer: vi.fn((options) => options),
  tool: vi.fn((name, description, inputSchema, handler) => ({ name, description, inputSchema, handler })),
}));
const queryMock = sdkMock.query;
vi.mock("@anthropic-ai/claude-agent-sdk", () => sdkMock);

describe("validateStaticProject", () => {
  it("rejects agent scripts", async () => {
    const root = await mkdtemp(join(tmpdir(), "agentic-"));
    await mkdir(join(root, "pages"));
    await writeFile(join(root, "manifest.json"), JSON.stringify({ version: 1, name: "Acme", entryPageId: "home", pages: [{ id: "home", path: "/", title: "Home", file: "pages/home.html" }] }));
    await writeFile(join(root, "pages/home.html"), '<main data-builder-id="hero"><script>alert(1)</script></main>');
    await expect(validateStaticProject(root)).rejects.toBeInstanceOf(ProjectValidationError);
  });
});

describe("live staging preview", () => {
  it("tracks a staging directory while it is in flight and clears it once promoted", async () => {
    const root = await mkdtemp(join(tmpdir(), "agentic-staging-"));
    const storage = new SiteBuilderStorage();
    storage.createChat({ id: "chat", title: "Acme" });
    const service = new AgenticProjectService(root, storage);
    expect(service.currentStagingDirectory("chat")).toBeUndefined();

    const { path, baseRevision } = await service.createStaging("chat", 0);
    expect(service.currentStagingDirectory("chat")).toBe(path);

    await writeFile(join(path, "manifest.json"), JSON.stringify({ version: 1, name: "Acme", entryPageId: "home", pages: [{ id: "home", path: "/", title: "Home", file: "pages/home.html" }] }));
    await mkdir(join(path, "pages"));
    await writeFile(join(path, "pages/home.html"), '<main data-builder-id="hero">Hi</main>');
    await service.promoteStaging("chat", path, baseRevision, "agent");

    expect(service.currentStagingDirectory("chat")).toBeUndefined();
    storage.close();
  });

  it("discards a staging directory and clears it from the live-preview map", async () => {
    const root = await mkdtemp(join(tmpdir(), "agentic-staging-discard-"));
    const storage = new SiteBuilderStorage();
    storage.createChat({ id: "chat", title: "Acme" });
    const service = new AgenticProjectService(root, storage);
    const { path } = await service.createStaging("chat", 0);
    expect(service.currentStagingDirectory("chat")).toBe(path);

    await service.discardStaging("chat", path);

    expect(service.currentStagingDirectory("chat")).toBeUndefined();
    await expect(readFile(join(path, "manifest.json"), "utf8")).rejects.toThrow();
    storage.close();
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

  it("keeps the visual order when moving multiple selected elements after a target", async () => {
    const root = await mkdtemp(join(tmpdir(), "agentic-multi-move-"));
    const storage = new SiteBuilderStorage();
    storage.createChat({ id: "chat", title: "Acme" });
    const service = new AgenticProjectService(root, storage);
    await service.seed("chat", { version: 1, name: "Acme", entryPageId: "home", pages: [{ id: "home", path: "/", title: "Home", file: "pages/home.html" }] }, {
      "pages/home.html": '<!doctype html><html><body><main data-builder-id="list" data-builder-dropzone><p data-builder-id="one">One</p><p data-builder-id="two">Two</p><p data-builder-id="three">Three</p><p data-builder-id="four">Four</p></main></body></html>',
    });
    await service.applyEditorCommand("chat", 1, "home", { type: "move", ids: ["one", "two"], targetId: "four", position: "after" });
    const result = await readFile(join(service.revisionDirectory("chat", 2), "pages/home.html"), "utf8");
    expect(result.indexOf("Three")).toBeLessThan(result.indexOf("Four"));
    expect(result.indexOf("Four")).toBeLessThan(result.indexOf("One"));
    expect(result.indexOf("One")).toBeLessThan(result.indexOf("Two"));
    storage.close();
  });

  it("applies a style command to every selected element", async () => {
    const root = await mkdtemp(join(tmpdir(), "agentic-style-"));
    const storage = new SiteBuilderStorage();
    storage.createChat({ id: "chat", title: "Acme" });
    const service = new AgenticProjectService(root, storage);
    await service.seed("chat", { version: 1, name: "Acme", entryPageId: "home", pages: [{ id: "home", path: "/", title: "Home", file: "pages/home.html" }] }, {
      "pages/home.html": '<!doctype html><html><body><p data-builder-id="one">One</p><p data-builder-id="two">Two</p></body></html>',
    });
    await service.applyEditorCommand("chat", 1, "home", { type: "set-style", ids: ["one", "two"], property: "color", value: "#123456" });
    const result = await readFile(join(service.revisionDirectory("chat", 2), "pages/home.html"), "utf8");
    expect(result.match(/color: #123456;/g)).toHaveLength(2);
    storage.close();
  });

  it("promotes a draft of editor commands as one revision", async () => {
    const root = await mkdtemp(join(tmpdir(), "agentic-batch-"));
    const storage = new SiteBuilderStorage();
    storage.createChat({ id: "chat", title: "Acme" });
    const service = new AgenticProjectService(root, storage);
    await service.seed("chat", { version: 1, name: "Acme", entryPageId: "home", pages: [{ id: "home", path: "/", title: "Home", file: "pages/home.html" }] }, {
      "pages/home.html": '<!doctype html><html><body><p data-builder-id="copy">Old copy</p></body></html>',
    });
    const revision = await service.applyEditorCommands("chat", 1, "home", [
      { type: "set-style", ids: ["copy"], property: "color", value: "#123456" },
      { type: "set-html", id: "copy", html: "New <strong>copy</strong>" },
    ]);
    expect(revision.revision).toBe(2);
    expect(storage.listRevisions("chat")).toHaveLength(2);
    const result = await readFile(join(service.revisionDirectory("chat", 2), "pages/home.html"), "utf8");
    expect(result).toContain("color: #123456;");
    expect(result).toContain("New <strong>copy</strong>");
    storage.close();
  });

  it("rejects freeform coordinates outside a declared freeform container", async () => {
    const root = await mkdtemp(join(tmpdir(), "agentic-freeform-"));
    const storage = new SiteBuilderStorage();
    storage.createChat({ id: "chat", title: "Acme" });
    const service = new AgenticProjectService(root, storage);
    await service.seed("chat", { version: 1, name: "Acme", entryPageId: "home", pages: [{ id: "home", path: "/", title: "Home", file: "pages/home.html" }] }, {
      "pages/home.html": '<!doctype html><html><body><p data-builder-id="one">One</p></body></html>',
    });
    await expect(service.applyEditorCommand("chat", 1, "home", { type: "set-freeform-position", id: "one", breakpoint: "desktop", x: "10px", y: "20px" })).rejects.toThrow("Freeform positioning");
    storage.close();
  });

  it("persists inline text and a safe uploaded image as new revisions", async () => {
    const root = await mkdtemp(join(tmpdir(), "agentic-inline-"));
    const storage = new SiteBuilderStorage();
    storage.createChat({ id: "chat", title: "Acme" });
    const service = new AgenticProjectService(root, storage);
    await service.seed("chat", { version: 1, name: "Acme", entryPageId: "home", pages: [{ id: "home", path: "/", title: "Home", file: "pages/home.html" }] }, {
      "pages/home.html": '<!doctype html><html><body><p data-builder-id="copy">Old copy</p><img data-builder-id="photo" src="/assets/old.png" alt="Old"></body></html>',
    });
    await service.applyEditorCommand("chat", 1, "home", { type: "set-html", id: "copy", html: "New <strong>copy</strong>" });
    await service.applyEditorCommand("chat", 2, "home", { type: "set-image", id: "photo", src: "data:image/png;base64,aGVsbG8=" });
    const result = await readFile(join(service.revisionDirectory("chat", 3), "pages/home.html"), "utf8");
    expect(result).toContain("New <strong>copy</strong>");
    expect(result).toContain("data:image/png;base64,aGVsbG8=");
    storage.close();
  });

  it("preserves only safe inline formatting in rich-text edits", async () => {
    const root = await mkdtemp(join(tmpdir(), "agentic-rich-text-"));
    const storage = new SiteBuilderStorage();
    storage.createChat({ id: "chat", title: "Acme" });
    const service = new AgenticProjectService(root, storage);
    await service.seed("chat", { version: 1, name: "Acme", entryPageId: "home", pages: [{ id: "home", path: "/", title: "Home", file: "pages/home.html" }] }, {
      "pages/home.html": '<!doctype html><html><body><p data-builder-id="copy">Old copy</p></body></html>',
    });
    await service.applyEditorCommand("chat", 1, "home", { type: "set-html", id: "copy", html: 'New <strong>copy</strong><script>alert(1)</script>' });
    const result = await readFile(join(service.revisionDirectory("chat", 2), "pages/home.html"), "utf8");
    expect(result).toContain("New <strong>copy</strong>alert(1)");
    expect(result).not.toContain("<script");
    storage.close();
  });
});

describe("ClaudeAgentRunner session continuity", () => {
  function sessionEvents(sessionId: string) {
    return (async function* () {
      yield { type: "system" as const, subtype: "init" as const, session_id: sessionId };
      yield { type: "result" as const, subtype: "success" as const, session_id: sessionId };
    })();
  }

  it("resumes the same chat's Claude session on its next turn", async () => {
    queryMock.mockReset();
    queryMock.mockImplementationOnce(() => sessionEvents("session-1"));
    queryMock.mockImplementationOnce(() => sessionEvents("session-1"));
    const runner = new ClaudeAgentRunner("test-key");

    for await (const event of runner.run({ prompt: "build a page", projectDir: "/tmp/turn-1", chatId: "chat-a", revision: 1 })) void event;
    for await (const event of runner.run({ prompt: "make it blue", projectDir: "/tmp/turn-2", chatId: "chat-a", revision: 2 })) void event;

    expect(queryMock.mock.calls[0][0].options.resume).toBeUndefined();
    expect(queryMock.mock.calls[1][0].options.resume).toBe("session-1");
  });

  it("does not resume a different chat's session", async () => {
    queryMock.mockReset();
    queryMock.mockImplementationOnce(() => sessionEvents("session-a"));
    queryMock.mockImplementationOnce(() => sessionEvents("session-b"));
    const runner = new ClaudeAgentRunner("test-key");

    for await (const event of runner.run({ prompt: "build a page", projectDir: "/tmp/a", chatId: "chat-a", revision: 1 })) void event;
    for await (const event of runner.run({ prompt: "build a page", projectDir: "/tmp/b", chatId: "chat-b", revision: 1 })) void event;

    expect(queryMock.mock.calls[1][0].options.resume).toBeUndefined();
  });

  it("appends canonical business context retrieved by the API", async () => {
    queryMock.mockReset();
    queryMock.mockImplementationOnce(() => sessionEvents("session-business"));
    const runner = new ClaudeAgentRunner("test-key");

    for await (const event of runner.run({ prompt: "build a site", projectDir: "/tmp/business", chatId: "chat-business", revision: 1, businessContext: { name: "Ember", industry: "Coffee" } })) void event;

    expect(queryMock.mock.calls[0][0].prompt).toContain("Canonical business context");
    expect(queryMock.mock.calls[0][0].prompt).toContain('"brand":"Ember"');
  });

  it("exposes only the configured Pexels MCP search tool, plus the always-on validator tool", async () => {
    queryMock.mockReset();
    queryMock.mockImplementationOnce(() => sessionEvents("session-pexels"));
    const runner = new ClaudeAgentRunner("test-key", "haiku", "pexels-key");

    for await (const event of runner.run({ prompt: "build a site", projectDir: "/tmp/pexels", chatId: "chat-pexels", revision: 1 })) void event;

    const options = queryMock.mock.calls[0][0].options;
    expect(options.allowedTools).toContain("mcp__pexels__search_stock_photos");
    expect(options.allowedTools).toContain("mcp__validator__check_page_html");
    expect(options.mcpServers?.pexels).toBeDefined();
    expect(options.mcpServers?.validator).toBeDefined();
    expect(options.plugins).toEqual([
      expect.objectContaining({ type: "local", skipMcpDiscovery: true }),
      expect.objectContaining({ type: "local", skipMcpDiscovery: true }),
    ]);
    expect(options.skills).toEqual(["frontend-design:frontend-design", "site-validator:site-validator"]);
    expect(options.disallowedTools).toEqual(expect.arrayContaining(["Bash", "WebFetch", "WebSearch"]));
  });

  it("exposes the validator tool even without a Pexels key configured", async () => {
    queryMock.mockReset();
    queryMock.mockImplementationOnce(() => sessionEvents("session-no-pexels"));
    const runner = new ClaudeAgentRunner("test-key");

    for await (const event of runner.run({ prompt: "build a site", projectDir: "/tmp/no-pexels", chatId: "chat-no-pexels", revision: 1 })) void event;

    const options = queryMock.mock.calls[0][0].options;
    expect(options.allowedTools).toContain("mcp__validator__check_page_html");
    expect(options.allowedTools).not.toContain("mcp__pexels__search_stock_photos");
    expect(options.mcpServers?.validator).toBeDefined();
    expect(options.mcpServers?.pexels).toBeUndefined();
  });
});

describe("checkPageContent", () => {
  it("rejects a script tag", () => {
    expect(checkPageContent('<main data-builder-id="hero"><script>alert(1)</script></main>')).toEqual({
      ok: false,
      reason: expect.stringContaining("executable"),
    });
  });

  it("rejects an inline event handler", () => {
    expect(checkPageContent('<button data-builder-id="cta" onclick="doThing()">Go</button>')).toEqual({
      ok: false,
      reason: expect.stringContaining("executable"),
    });
  });

  it("rejects a page missing a data-builder-id", () => {
    expect(checkPageContent("<main><p>No ids here</p></main>")).toEqual({
      ok: false,
      reason: expect.stringContaining("data-builder-id"),
    });
  });

  it("accepts a clean page with a data-builder-id", () => {
    expect(checkPageContent('<main data-builder-id="hero"><p>Hello</p></main>')).toEqual({ ok: true });
  });
});
