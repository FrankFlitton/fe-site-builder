import { describe, expect, it, vi } from "vitest";
import { mkdtemp, readFile, writeFile, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { AgenticProjectService, validateStaticProject, ProjectValidationError, ClaudeAgentRunner } from "./index";
import { SiteBuilderStorage } from "@fe-site-builder/storage";

const queryMock = vi.hoisted(() => vi.fn());
vi.mock("@anthropic-ai/claude-agent-sdk", () => ({ query: queryMock }));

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
});
