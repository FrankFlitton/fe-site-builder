import { create } from "zustand";

interface ChangeHighlightState {
  lastChangedId?: string;
  /** Bumped on every markChanged call so repeat ids and rapid updates are each their own event, not deduped away by equal state. */
  version: number;
  markChanged: (sectionId: string) => void;
}

/**
 * Ephemeral cross-component signal: which section id just landed in the
 * live preview, so it can be flashed. A Zustand store rather than a DOM
 * CustomEvent, matching the rest of this app's cross-component signaling
 * (see agenticDraftStore.ts) — components subscribe directly instead of
 * the builder dispatching/listening for ad hoc document events.
 */
export const useChangeHighlightStore = create<ChangeHighlightState>((set) => ({
  lastChangedId: undefined,
  version: 0,
  markChanged: (sectionId) =>
    set((state) => ({ lastChangedId: sectionId, version: state.version + 1 })),
}));
