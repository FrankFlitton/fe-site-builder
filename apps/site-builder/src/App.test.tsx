import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import App from "./App";
import { useSessionsStore } from "@/store/sessions";

beforeEach(() => {
  localStorage.clear();
  useSessionsStore.setState({ sessions: {}, activeSessionId: null });
});

describe("App", () => {
  it("auto-creates a session on first load and shows it in the sidebar", () => {
    render(<App />);

    expect(screen.getByRole("button", { name: "+ New site" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Untitled site" })).toBeInTheDocument();
  });

  it("creates an additional session when clicking New site", async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole("button", { name: "+ New site" }));

    expect(screen.getAllByRole("button", { name: "Untitled site" })).toHaveLength(2);
  });
});
