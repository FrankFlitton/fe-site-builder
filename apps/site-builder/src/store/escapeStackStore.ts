import { create } from "zustand";

type EscapeEntry = { id: string; dismiss: () => void };

interface EscapeStackState {
  stack: EscapeEntry[];
  push: (entry: EscapeEntry) => void;
  remove: (id: string) => void;
  /** Dismisses only the most-recently-activated overlay, if any are open. */
  dismissTop: () => void;
}

/**
 * Shared registry of currently-open floating overlays (fullscreen preview,
 * the agentic selection toolbar, the chat dock, ...). Each overlay pushes
 * itself while active via `useEscapeDismiss` (see lib/useEscapeDismiss.ts)
 * so a single Escape press dismisses only the most-recently-activated one,
 * instead of every open overlay reacting to the same keypress at once.
 *
 * `dismissTop` is also called directly from AgenticPreview.tsx when the
 * preview iframe forwards a `sitebuilder:escape` message — the iframe is a
 * separate browsing context, so a native keydown there never reaches the
 * `window` listener below.
 */
export const useEscapeStackStore = create<EscapeStackState>((set, get) => ({
  stack: [],
  push: (entry) =>
    set((state) => ({ stack: [...state.stack.filter((item) => item.id !== entry.id), entry] })),
  remove: (id) => set((state) => ({ stack: state.stack.filter((item) => item.id !== id) })),
  dismissTop: () => get().stack.at(-1)?.dismiss(),
}));

if (typeof window !== "undefined") {
  window.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    useEscapeStackStore.getState().dismissTop();
  });
}
