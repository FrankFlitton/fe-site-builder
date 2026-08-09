import { describe, expect, it, vi } from "vitest";
import { debounce } from "./debounce";

describe("debounce", () => {
  it("only calls fn once, after the delay, when called rapidly", () => {
    vi.useFakeTimers();
    const fn = vi.fn();
    const debounced = debounce(fn, 66);

    debounced(1);
    debounced(2);
    debounced(3);
    expect(fn).not.toHaveBeenCalled();

    vi.advanceTimersByTime(66);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn).toHaveBeenCalledWith(3);
    vi.useRealTimers();
  });

  it("calls fn again after a fresh gap once the previous delay has elapsed", () => {
    vi.useFakeTimers();
    const fn = vi.fn();
    const debounced = debounce(fn, 66);

    debounced("a");
    vi.advanceTimersByTime(66);
    debounced("b");
    vi.advanceTimersByTime(66);

    expect(fn).toHaveBeenCalledTimes(2);
    expect(fn).toHaveBeenNthCalledWith(1, "a");
    expect(fn).toHaveBeenNthCalledWith(2, "b");
    vi.useRealTimers();
  });

  it("cancel() suppresses a pending call", () => {
    vi.useFakeTimers();
    const fn = vi.fn();
    const debounced = debounce(fn, 66);

    debounced(1);
    debounced.cancel();
    vi.advanceTimersByTime(100);

    expect(fn).not.toHaveBeenCalled();
    vi.useRealTimers();
  });
});
