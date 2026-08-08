// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useEscapeStackStore } from "./escapeStackStore";

beforeEach(() => {
  useEscapeStackStore.setState({ stack: [] });
});

describe("useEscapeStackStore", () => {
  it("dismisses only the most recently pushed entry", () => {
    const first = vi.fn();
    const second = vi.fn();
    useEscapeStackStore.getState().push({ id: "first", dismiss: first });
    useEscapeStackStore.getState().push({ id: "second", dismiss: second });

    useEscapeStackStore.getState().dismissTop();

    expect(second).toHaveBeenCalledOnce();
    expect(first).not.toHaveBeenCalled();
  });

  it("re-pushing an already-registered id moves it back to the top", () => {
    const first = vi.fn();
    const second = vi.fn();
    useEscapeStackStore.getState().push({ id: "first", dismiss: first });
    useEscapeStackStore.getState().push({ id: "second", dismiss: second });
    useEscapeStackStore.getState().push({ id: "first", dismiss: first });

    useEscapeStackStore.getState().dismissTop();

    expect(first).toHaveBeenCalledOnce();
    expect(second).not.toHaveBeenCalled();
  });

  it("falls through to the next entry once the top is removed", () => {
    const first = vi.fn();
    const second = vi.fn();
    useEscapeStackStore.getState().push({ id: "first", dismiss: first });
    useEscapeStackStore.getState().push({ id: "second", dismiss: second });
    useEscapeStackStore.getState().remove("second");

    useEscapeStackStore.getState().dismissTop();

    expect(first).toHaveBeenCalledOnce();
  });

  it("is a no-op when the stack is empty", () => {
    expect(() => useEscapeStackStore.getState().dismissTop()).not.toThrow();
  });

  it("dismisses the top entry on a real Escape keydown", () => {
    const dismiss = vi.fn();
    useEscapeStackStore.getState().push({ id: "only", dismiss });

    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));

    expect(dismiss).toHaveBeenCalledOnce();
  });

  it("ignores non-Escape keys", () => {
    const dismiss = vi.fn();
    useEscapeStackStore.getState().push({ id: "only", dismiss });

    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));

    expect(dismiss).not.toHaveBeenCalled();
  });
});
