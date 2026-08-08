import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useRef } from "react";
import { useAgenticReferenceStore } from "@/store/agenticReferenceStore";
import { FloatingPanel } from "./FloatingPanel";

function Harness({ onNewChat }: { onNewChat?: () => void }) {
  const boundsRef = useRef<HTMLDivElement>(null);
  return <div ref={boundsRef} className="relative h-160 w-240"><FloatingPanel boundsRef={boundsRef} onNewChat={onNewChat}><p>Thread content</p></FloatingPanel></div>;
}

afterEach(() => {
  vi.unstubAllGlobals();
  useAgenticReferenceStore.setState({ reference: null });
});

describe("FloatingPanel", () => {
  it("minimizes to a launcher, restores, and handles Escape", async () => {
    const user = userEvent.setup();
    render(<Harness />);

    const dock = screen.getByLabelText("Chat workspace");
    await user.click(screen.getByRole("button", { name: "Minimize chat" }));
    expect(dock).toHaveAttribute("data-minimized", "true");
    expect(screen.getByRole("button", { name: "Open chat" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Open chat" }));
    expect(dock).not.toHaveAttribute("data-minimized");
    fireEvent.keyDown(dock, { key: "Escape" });
    expect(dock).toHaveAttribute("data-minimized", "true");
    expect(screen.getByRole("button", { name: "Open chat" })).toBeInTheDocument();
  });

  it("uses a non-draggable bottom sheet on small screens", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined }));
    render(<Harness />);

    expect(screen.getByTestId("floating-chat-dock")).toHaveAttribute("data-mobile-sheet", "true");
    expect(screen.queryByLabelText("Resize chat panel")).not.toBeInTheDocument();
  });

  it("exposes a new-chat action in the assistant header", async () => {
    const user = userEvent.setup();
    const onNewChat = vi.fn();
    render(<Harness onNewChat={onNewChat} />);

    await user.click(screen.getByRole("button", { name: "New chat" }));
    expect(onNewChat).toHaveBeenCalledOnce();
  });

  it("reopens when the preview hands a selected element to Ask AI", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const dock = screen.getByTestId("floating-chat-dock");

    await user.click(screen.getByRole("button", { name: "Minimize chat" }));
    act(() => { useAgenticReferenceStore.getState().setReference({ pageId: "page", pageTitle: "Page", elements: [] }); });

    expect(dock).not.toHaveAttribute("data-minimized");
  });
});
