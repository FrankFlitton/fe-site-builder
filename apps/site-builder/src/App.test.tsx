import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App";
import { useSessionsStore } from "@/store/sessions";
import { useBrandStore } from "@/store/brandStore";
import { useMarketingBriefStore } from "@/store/marketingBriefStore";
import type { AgenticRevision, SectionNode } from "@fe-site-builder/schema";

beforeEach(() => {
  localStorage.clear();
  useSessionsStore.setState({ sessions: {}, activeSessionId: null });
  useBrandStore.setState({ profile: {}, onboarding: { status: "not_started", currentStep: 0 } });
  useMarketingBriefStore.setState({ brief: null });
  // Layout hydrates sessions from GET /api/chats on every mount. Stub it to
  // an empty list by default so tests stay hermetic (no real network call,
  // no session state leaking in from whatever a locally-running dev API
  // happens to have) — tests exercising their own fetch behavior override
  // this via their own vi.stubGlobal("fetch", ...) call, which fully
  // replaces this default.
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => [] }));
});

afterEach(() => vi.unstubAllGlobals());

function chatResponse(content: string) {
  const encoder = new TextEncoder();
  return {
    ok: true,
    body: new ReadableStream({
      start(controller) {
        controller.enqueue(encoder.encode(`${JSON.stringify({ message: { content } })}\n`));
        controller.close();
      },
    }),
    text: async () => "",
  };
}

function generatedPage(node: SectionNode, message: string) {
  return JSON.stringify([
    {
      type: "section",
      node,
    },
    { type: "message", text: message },
  ]);
}

function agenticSseResponse(events: Array<{ type: string; data: unknown }>) {
  const encoder = new TextEncoder();
  return {
    ok: true,
    body: new ReadableStream({
      start(controller) {
        for (const event of events) {
          controller.enqueue(encoder.encode(`event: ${event.type}\ndata: ${JSON.stringify(event.data)}\n\n`));
        }
        controller.close();
      },
    }),
    json: async () => ({}),
  };
}

describe("App", () => {
  it("opens the dedicated discovery flow before a first site exists", () => {
    render(<App />);

    expect(screen.getByRole("heading", { name: "What is your business called?" })).toBeInTheDocument();
    expect(screen.getByText("Business discovery")).toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "Message input" })).not.toBeInTheDocument();
  });

  it("lets someone finish setup later and then create an additional site", async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole("button", { name: "Finish later" }));
    await screen.findByRole("button", { name: "New site" });
    await user.click(screen.getByRole("button", { name: "New site" }));

    expect(screen.getAllByRole("button", { name: "Untitled site" })).toHaveLength(2);
    const activeSessionId = useSessionsStore.getState().activeSessionId!;
    expect(window.location.pathname).toBe(`/sites/${activeSessionId}`);
  });

  it("keeps onboarding focused and offers accessible discovery controls", () => {
    render(<App />);

    expect(screen.getByText("What is your business called?")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Skip" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Finish later" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Voice" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Continue" })).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Business name" })).toBeInTheDocument();
  });

  it("shows nine starters after setup and only seeds an editable unsent brief", async () => {
    useBrandStore.setState({
      onboarding: { status: "complete", currentStep: 9 },
    });
    const user = userEvent.setup();
    render(<App />);

    expect(screen.getByText("What are you promoting?")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /Start a .* campaign brief/ })).toHaveLength(4);
    await user.click(screen.getByRole("button", { name: "More" }));
    expect(screen.getAllByRole("button", { name: /Start a .* campaign brief/ })).toHaveLength(9);
    await user.click(screen.getByRole("button", { name: "Start a Launch campaign brief" }));

    expect(screen.getByRole("combobox", { name: "Campaign type" })).toHaveValue("Launch");
    const messageInput = screen.getByRole("textbox", { name: "Message input" });
    expect(messageInput).toHaveClass("sr-only");
    expect(messageInput).toHaveValue(
      "Create a launch landing page for our business. Use the shared business profile for the copy and visual direction.",
    );
    await user.selectOptions(screen.getByRole("combobox", { name: "Campaign type" }), "Announcement");
    expect(screen.getByRole("textbox", { name: "Message input" })).toHaveValue(
      "Create an announcement landing page for our business. Use the shared business profile for the copy and visual direction.",
    );
    await user.selectOptions(screen.getByRole("combobox", { name: "Campaign type" }), "");
    expect(screen.queryByRole("combobox", { name: "Campaign type" })).not.toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Message input" })).toHaveValue("");
    expect(screen.queryByText("Thinking…")).not.toBeInTheDocument();
  });

  it("dismisses a campaign brief as soon as its generated instruction is sent", async () => {
    useBrandStore.setState({ onboarding: { status: "complete", currentStep: 9 } });
    const encoder = new TextEncoder();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: true,
      body: new ReadableStream({
        start(controller) {
          controller.enqueue(encoder.encode(`${JSON.stringify({ message: { content: '[{"type":"message","text":"Built it."}]' } })}\n`));
          controller.close();
        },
      }),
      text: async () => "",
    }));
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("button", { name: "Model" }));
    await user.click(await screen.findByRole("menuitemradio", { name: "GPT-OSS 120B (Ollama Cloud)" }));
    await user.click(screen.getByRole("button", { name: "More" }));
    await user.click(screen.getByRole("button", { name: "Start a Launch campaign brief" }));
    await user.click(screen.getByRole("button", { name: "Send message" }));

    await waitFor(() => {
      expect(screen.queryByRole("combobox", { name: "Campaign type" })).not.toBeInTheDocument();
    });
  });

  it("keeps the draft focused until the streamed revision is ready to preview", async () => {
    useBrandStore.setState({ onboarding: { status: "complete", currentStep: 9 } });
    const revision: AgenticRevision = {
      chatId: "agent-chat",
      revision: 1,
      hash: "revision-one",
      source: "agent",
      createdAt: "2026-01-01T00:00:00.000Z",
      manifest: {
        version: 1,
        name: "Bakery",
        entryPageId: "home",
        pages: [{ id: "home", path: "/", title: "Home", file: "pages/home.html" }],
      },
    };
    vi.stubGlobal("fetch", vi.fn((url: string) => {
      if (url.endsWith("/api/chats")) {
        return Promise.resolve({ ok: true, status: 200, json: async () => ({ id: "agent-chat" }) });
      }
      if (url.endsWith("/business-context")) {
        return Promise.resolve({ ok: true, status: 204, json: async () => ({}) });
      }
      if (url.endsWith("/agentic/generate")) {
        return Promise.resolve(agenticSseResponse([
          { type: "status", data: { text: "Claude is planning the site" } },
          { type: "reasoning", data: { text: "I’ll inspect the current page before I start." } },
          { type: "tool", data: { name: "Read", input: { file_path: "pages/index.html" } } },
          { type: "agentic-revision", data: revision },
        ]));
      }
      return Promise.resolve({ ok: true, status: 200, json: async () => ({}) });
    }));
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole("button", { name: "Model" }));
    await user.click(await screen.findByRole("menuitemradio", { name: "Claude Haiku" }));
    await user.type(screen.getByRole("textbox", { name: "Message input" }), "Build a bakery site");
    await user.click(screen.getByRole("button", { name: "Send message" }));

    await waitFor(() => {
      expect(useSessionsStore.getState().sessions[useSessionsStore.getState().activeSessionId!]?.messages.at(-1)?.content)
        .toBe("I’ll inspect the current page before I start.\n\nYour agentic HTML site is ready to review.");
    });
    expect(screen.getByText("Agentic revision ready")).toBeInTheDocument();
    expect(screen.queryByText("Thinking…")).not.toBeInTheDocument();
    expect(screen.getAllByText("Claude is planning the site").at(-1)).toBeInTheDocument();
    expect(screen.getByText("Used tool: Read")).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Message input" })).toBeInTheDocument();
    expect(useSessionsStore.getState().sessions[useSessionsStore.getState().activeSessionId!]?.messages.at(-1)?.generationEvents)
      .not.toContainEqual(expect.objectContaining({ type: "reasoning" }));
    await waitFor(() => expect(screen.getByTitle("Agentic preview: Home")).toBeInTheDocument());
  });

  it("retries an assistant response and replaces its generated page instead of compounding it", async () => {
    useBrandStore.setState({ onboarding: { status: "complete", currentStep: 9 } });
    const chatMock = vi.fn()
      .mockResolvedValueOnce(chatResponse(generatedPage(
        { id: "first-footer", kind: "footer", variant: "simple", content: { companyName: "First footer" } },
        "First draft.",
      )))
      .mockResolvedValueOnce(chatResponse(generatedPage(
        { id: "hero", kind: "hero", variant: "centered-poster", content: { headline: "Retried hero" } },
        "Retried draft.",
      )));
    // Layout also fetches GET .../api/chats (session hydration) on mount —
    // route by URL so that unrelated call doesn't consume a /api/chat
    // response meant for actual generation.
    vi.stubGlobal("fetch", vi.fn((url: string) => (url.endsWith("/api/chat") ? chatMock() : Promise.resolve({ ok: true, status: 200, json: async () => [] }))));
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("button", { name: "Model" }));
    await user.click(await screen.findByRole("menuitemradio", { name: "GPT-OSS 120B (Ollama Cloud)" }));

    await user.type(screen.getByRole("textbox", { name: "Message input" }), "Build a hero");
    await user.click(screen.getByRole("button", { name: "Send message" }));
    await screen.findByText("First draft.");
    expect(screen.getByText("Added footer section")).toBeInTheDocument();
    expect(screen.getByText("Response ready")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Retry" }));

    await screen.findByText("Retried draft.");
    expect(chatMock).toHaveBeenCalledTimes(2);
    expect(screen.queryByText("First draft.")).not.toBeInTheDocument();
    const root = screen.getByTestId("shadow-preview-host").shadowRoot!;
    expect(root.textContent).toContain("Retried hero");
    expect(root.textContent).not.toContain("First footer");
  });

  it("edits a user request and regenerates from the page state before that request", async () => {
    useBrandStore.setState({ onboarding: { status: "complete", currentStep: 9 } });
    const chatMock = vi.fn()
      .mockResolvedValueOnce(chatResponse(generatedPage(
        { id: "original-footer", kind: "footer", variant: "simple", content: { companyName: "Original footer" } },
        "Original draft.",
      )))
      .mockResolvedValueOnce(chatResponse(generatedPage(
        { id: "hero", kind: "hero", variant: "centered-poster", content: { headline: "Edited hero" } },
        "Edited draft.",
      )));
    // Layout also fetches GET .../api/chats (session hydration) on mount —
    // route by URL so that unrelated call doesn't consume a /api/chat
    // response meant for actual generation.
    vi.stubGlobal("fetch", vi.fn((url: string) => (url.endsWith("/api/chat") ? chatMock() : Promise.resolve({ ok: true, status: 200, json: async () => [] }))));
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("button", { name: "Model" }));
    await user.click(await screen.findByRole("menuitemradio", { name: "GPT-OSS 120B (Ollama Cloud)" }));

    await user.type(screen.getByRole("textbox", { name: "Message input" }), "Build the original hero");
    await user.click(screen.getByRole("button", { name: "Send message" }));
    await screen.findByText("Original draft.");
    await user.click(screen.getByRole("button", { name: "Edit" }));

    const editInput = screen.getByTestId("edit-composer-input");
    await user.clear(editInput);
    await user.type(editInput, "Build the edited hero");
    await user.click(screen.getByRole("button", { name: "Update" }));

    await screen.findByText("Edited draft.");
    expect(chatMock).toHaveBeenCalledTimes(2);
    expect(screen.queryByText("Original draft.")).not.toBeInTheDocument();
    expect(screen.getByText("Build the edited hero")).toBeInTheDocument();
    const root = screen.getByTestId("shadow-preview-host").shadowRoot!;
    expect(root.textContent).toContain("Edited hero");
    expect(root.textContent).not.toContain("Original footer");
  });
});
