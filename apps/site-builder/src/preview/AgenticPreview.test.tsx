import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AgenticArtifact } from "@fe-site-builder/schema";
import { useAgenticDraftStore } from "@/store/agenticDraftStore";
import { useEscapeStackStore } from "@/store/escapeStackStore";
import { AgenticPreview } from "./AgenticPreview";

const revision: AgenticArtifact = {
  activeRevision: 1,
  revisions: [{
    chatId: "chat",
    revision: 1,
    hash: "revision-one",
    source: "agent",
    createdAt: "2026-01-01T00:00:00.000Z",
    manifest: {
      version: 1,
      name: "Acme",
      entryPageId: "home",
      pages: [{ id: "home", path: "/", title: "Home", file: "pages/home.html" }],
    },
  }],
};

function EditorPreviewHarness({ onArtifactChange }: { onArtifactChange: (artifact: AgenticArtifact) => void }) {
  const [artifact, setArtifact] = useState(revision);
  return <AgenticPreview chatId="chat" artifact={artifact} editing onArtifactChange={(next) => {
    onArtifactChange(next);
    setArtifact(next);
  }} />;
}

afterEach(() => {
  vi.unstubAllGlobals();
  useAgenticDraftStore.setState({ byChat: {} });
});

describe("AgenticPreview promotion handoff", () => {
  it("opens a route-pinned version and returns to the latest route on selection", async () => {
    const user = userEvent.setup();
    const onViewedRevisionChange = vi.fn();
    const latest = {
      ...revision,
      activeRevision: 2,
      revisions: [
        revision.revisions[0],
        { ...revision.revisions[0], revision: 2, hash: "revision-two", source: "editor" as const },
      ],
    };
    render(
      <AgenticPreview
        chatId="chat"
        artifact={latest}
        editing
        requestedVersion={1}
        onViewedRevisionChange={onViewedRevisionChange}
      />,
    );

    await waitFor(() => expect(screen.getByTitle("Agentic preview: Home")).toHaveAttribute("src", expect.stringContaining("--1.portico.localhost")));
    await user.selectOptions(screen.getByRole("combobox", { name: "Preview version" }), "2");
    expect(onViewedRevisionChange).toHaveBeenCalledWith(undefined);
  });

  it("keeps the selected-element toolbar focused on editing controls", () => {
    render(<AgenticPreview chatId="chat" artifact={revision} editing />);
    const frame = screen.getByTitle("Agentic preview: Home");

    act(() => {
      window.dispatchEvent(new MessageEvent("message", {
        origin: "null",
        source: (frame as HTMLIFrameElement).contentWindow,
        data: {
          type: "sitebuilder:select",
          ids: ["featured-card-text"],
          items: [{
            id: "featured-card-text",
            label: "As families prepare for the new school year",
            tagName: "p",
            textEditable: true,
          }],
        },
      }));
    });

    const toolbar = screen.getByRole("toolbar", { name: "Edit selected elements" });
    expect(toolbar).not.toHaveTextContent("#featured-card-text");
    expect(toolbar).not.toHaveTextContent("Drag to reorder");
    expect(toolbar).not.toHaveTextContent("unsaved");
    expect(screen.getByRole("button", { name: /edit/i })).toBeInTheDocument();
  });

  it("dismisses the top of the shared escape stack when the iframe hands off an Escape it had nothing local to use", () => {
    render(<AgenticPreview chatId="chat" artifact={revision} editing />);
    const frame = screen.getByTitle("Agentic preview: Home");
    const dismiss = vi.fn();
    useEscapeStackStore.getState().push({ id: "other-overlay", dismiss });

    act(() => {
      window.dispatchEvent(new MessageEvent("message", {
        origin: "null",
        source: (frame as HTMLIFrameElement).contentWindow,
        data: { type: "sitebuilder:escape" },
      }));
    });

    expect(dismiss).toHaveBeenCalledOnce();
    useEscapeStackStore.getState().remove("other-overlay");
  });

  it("holds the draft iframe until its promoted revision reaches the preview", async () => {
    const view = render(<AgenticPreview chatId="chat" editing={false} />);

    act(() => {
      useAgenticDraftStore.getState().startDraft("chat");
    });
    expect(screen.getByTitle("Agentic preview: generating")).toBeInTheDocument();

    act(() => {
      useAgenticDraftStore.getState().endDraft("chat", 1);
    });
    // The SSE stream has ended, but React has not received the versioned
    // artifact yet. Keep the focused draft instead of showing the empty
    // generation placeholder.
    expect(screen.getByTitle("Agentic preview: generating")).toBeInTheDocument();

    view.rerender(<AgenticPreview chatId="chat" artifact={revision} editing={false} />);
    await waitFor(() => expect(screen.getByTitle("Agentic preview: Home")).toBeInTheDocument());
    expect(screen.queryByTitle("Agentic preview: generating")).not.toBeInTheDocument();
  });

  it("keeps a dragged edit by advancing directly to the promoted editor revision", async () => {
    const user = userEvent.setup();
    const onArtifactChange = vi.fn();
    const editedRevision = { ...revision.revisions[0], revision: 2, source: "editor" as const, hash: "revision-two" };
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: true,
      status: 201,
      json: async () => editedRevision,
    }));
    render(<EditorPreviewHarness onArtifactChange={onArtifactChange} />);
    const frame = screen.getByTitle("Agentic preview: Home");

    act(() => {
      window.dispatchEvent(new MessageEvent("message", {
        origin: "null",
        source: (frame as HTMLIFrameElement).contentWindow,
        data: { type: "sitebuilder:move", ids: ["second"], targetId: "first", position: "before", scrollY: 120 },
      }));
    });
    await user.click(screen.getByRole("button", { name: "Save 1" }));

    await waitFor(() => expect(onArtifactChange).toHaveBeenCalledWith({
      activeRevision: 2,
      revisions: [revision.revisions[0], editedRevision],
    }));
    await waitFor(() => expect(screen.getByTitle("Agentic preview: Home")).toHaveAttribute("src", expect.stringContaining("--2.portico.localhost")));
  });
});
