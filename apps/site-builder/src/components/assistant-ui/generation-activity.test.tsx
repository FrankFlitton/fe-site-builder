import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { GenerationActivity } from "./generation-activity";
import type { GenerationEvent } from "@/chat/generationEvents";

function event(overrides: Partial<GenerationEvent>): GenerationEvent {
  return {
    id: "evt-1",
    type: "status",
    status: "running",
    label: "Working",
    createdAt: Date.now(),
    ...overrides,
  };
}

describe("GenerationActivity", () => {
  it("shows a pulsing dot matrix, not a checkmark, while a status row is still running", () => {
    render(<GenerationActivity events={[event({ status: "running", label: "Thinking through the request" })]} />);

    expect(screen.getByRole("status", { name: "Thinking through the request" })).toHaveAttribute("data-state", "thinking");
  });

  it("shows a checkmark and a terminal icon once a status row completes, not the dot matrix", () => {
    const { container } = render(
      <GenerationActivity events={[event({ status: "complete", label: "Response ready" })]} />,
    );

    expect(screen.getByText("Response ready")).toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(container.querySelector(".lucide-check")).toBeInTheDocument();
    expect(container.querySelector(".lucide-terminal")).toBeInTheDocument();
  });

  it("shows a wrench icon for a completed tool-call row", () => {
    const { container } = render(
      <GenerationActivity events={[event({ type: "tool", status: "complete", label: "Used tool: Read" })]} />,
    );

    expect(container.querySelector(".lucide-wrench")).toBeInTheDocument();
  });

  it("keeps the red dot matrix for an errored row instead of a checkmark", () => {
    render(<GenerationActivity events={[event({ status: "error", label: "Generation failed" })]} />);

    expect(screen.getByRole("status", { name: "Generation failed" })).toHaveAttribute("data-state", "error");
  });
});
