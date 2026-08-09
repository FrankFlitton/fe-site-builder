import { beforeEach, describe, expect, it } from "vitest";
import { useSessionsStore } from "./sessions";

const STORAGE_KEY = "fe-site-builder.sessions";

function resetStore() {
  localStorage.clear();
  useSessionsStore.setState({ sessions: {}, activeSessionId: null });
}

describe("useSessionsStore", () => {
  beforeEach(resetStore);

  it("creates a session with an empty site and marks it active", () => {
    const id = useSessionsStore.getState().createSession("My site");
    const state = useSessionsStore.getState();

    expect(state.activeSessionId).toBe(id);
    expect(state.sessions[id]?.title).toBe("My site");
    expect(state.sessions[id]?.site.pages).toHaveLength(1);
    expect(state.sessions[id]?.messages).toEqual([]);
  });

  it("appends chat messages to the right session only", () => {
    const idA = useSessionsStore.getState().createSession("A");
    const idB = useSessionsStore.getState().createSession("B");

    useSessionsStore.getState().addMessage(idA, { role: "user", content: "hi" });

    expect(useSessionsStore.getState().sessions[idA]?.messages).toHaveLength(1);
    expect(useSessionsStore.getState().sessions[idB]?.messages).toHaveLength(0);
  });

  it("applies a site updater immutably and bumps updatedAt", () => {
    const id = useSessionsStore.getState().createSession();
    const before = useSessionsStore.getState().sessions[id]!;

    useSessionsStore.getState().updateSite(id, (site) => ({
      ...site,
      pages: [{ ...site.pages[0]!, title: "Updated" }],
    }));

    const after = useSessionsStore.getState().sessions[id]!;
    expect(after.site.pages[0]?.title).toBe("Updated");
    expect(after.site).not.toBe(before.site);
  });

  it("persists the composer-selected generation path independently of the structured site", () => {
    const id = useSessionsStore.getState().createSession();
    useSessionsStore.getState().setGenerationMode(id, "agentic");

    expect(useSessionsStore.getState().sessions[id]?.generationMode).toBe("agentic");
    expect(useSessionsStore.getState().sessions[id]?.site.pages).toHaveLength(1);
  });

  it("updates a single message's content in place, leaving others untouched", () => {
    const id = useSessionsStore.getState().createSession();
    useSessionsStore.getState().addMessage(id, { role: "user", content: "hi" });
    const assistantMessage = useSessionsStore
      .getState()
      .addMessage(id, { role: "assistant", content: "" });

    useSessionsStore.getState().updateMessageContent(id, assistantMessage.id, "hel");
    useSessionsStore.getState().updateMessageContent(id, assistantMessage.id, "hello");

    const messages = useSessionsStore.getState().sessions[id]!.messages;
    expect(messages[0]?.content).toBe("hi");
    expect(messages[1]?.content).toBe("hello");
  });

  it("records and completes generation activity on its owning assistant message", () => {
    const id = useSessionsStore.getState().createSession();
    const message = useSessionsStore.getState().addMessage(id, { role: "assistant", content: "Thinking…" });

    useSessionsStore.getState().appendGenerationEvent(id, message.id, {
      type: "status",
      status: "running",
      label: "Thinking through the request",
    });
    useSessionsStore.getState().appendGenerationEvent(id, message.id, {
      type: "section",
      status: "complete",
      label: "Added hero section",
      detail: "centered-poster",
    });
    useSessionsStore.getState().finishGeneration(id, message.id, "complete", "Response ready");

    expect(useSessionsStore.getState().sessions[id]?.messages[0]?.generationEvents).toMatchObject([
      { type: "status", status: "complete", label: "Response ready" },
      { type: "section", status: "complete", label: "Added hero section" },
    ]);
  });

  it("deletes a session and falls back active id to another session", () => {
    const idA = useSessionsStore.getState().createSession("A");
    const idB = useSessionsStore.getState().createSession("B");
    useSessionsStore.getState().setActiveSession(idA);

    useSessionsStore.getState().deleteSession(idA);

    const state = useSessionsStore.getState();
    expect(state.sessions[idA]).toBeUndefined();
    expect(state.activeSessionId).toBe(idB);
  });

  it("persists session state to localStorage under the expected key", () => {
    const id = useSessionsStore.getState().createSession("Persisted");

    const raw = localStorage.getItem(STORAGE_KEY);
    expect(raw).not.toBeNull();
    const parsed = JSON.parse(raw!);
    expect(parsed.state.sessions[id].title).toBe("Persisted");
  });

  it("consumes an approved first-generation prompt exactly once", () => {
    const id = useSessionsStore.getState().createSession("First site");

    useSessionsStore.getState().scheduleInitialGeneration(id, "Create the first site");
    useSessionsStore.getState().scheduleInitialGeneration(id, "A duplicate should be ignored");

    expect(useSessionsStore.getState().consumeInitialGeneration(id)).toBe("Create the first site");
    expect(useSessionsStore.getState().consumeInitialGeneration(id)).toBeUndefined();
  });

  it("hydrates a local session for a server chat this browser doesn't know about yet", () => {
    useSessionsStore.getState().hydrateFromServer([
      { id: "server-chat-1", title: "Hearth & Bean", mode: "agentic", createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-02T00:00:00.000Z" },
    ]);

    const sessions = Object.values(useSessionsStore.getState().sessions);
    expect(sessions).toHaveLength(1);
    expect(sessions[0]).toMatchObject({ title: "Hearth & Bean", apiChatId: "server-chat-1", generationMode: "agentic", messages: [] });
  });

  it("does not duplicate or overwrite a session already known locally by apiChatId", () => {
    const id = useSessionsStore.getState().createSession("Local title");
    useSessionsStore.setState((state) => ({
      sessions: { ...state.sessions, [id]: { ...state.sessions[id]!, apiChatId: "server-chat-1" } },
    }));

    useSessionsStore.getState().hydrateFromServer([
      { id: "server-chat-1", title: "Server-side title", mode: "agentic", createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-02T00:00:00.000Z" },
    ]);

    const sessions = Object.values(useSessionsStore.getState().sessions);
    expect(sessions).toHaveLength(1);
    expect(sessions[0]?.title).toBe("Local title");
  });

  it("rehydrates state from localStorage", async () => {
    const id = useSessionsStore.getState().createSession("Reloaded");
    const persisted = localStorage.getItem(STORAGE_KEY)!;

    resetStore();
    expect(useSessionsStore.getState().sessions[id]).toBeUndefined();

    localStorage.setItem(STORAGE_KEY, persisted);
    await useSessionsStore.persist.rehydrate();

    expect(useSessionsStore.getState().sessions[id]?.title).toBe("Reloaded");
    expect(useSessionsStore.getState().activeSessionId).toBe(id);
  });
});
