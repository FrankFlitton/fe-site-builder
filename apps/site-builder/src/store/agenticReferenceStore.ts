import { create } from "zustand";

export type AgenticReference = {
  pageId: string;
  pageTitle: string;
  elements: { id: string; label: string; tagName: string }[];
};

interface AgenticReferenceState {
  /** A one-shot handoff set by AgenticPreview's "Ask AI"; consumed by the composer. */
  reference: AgenticReference | null;
  setReference: (reference: AgenticReference) => void;
  clearReference: () => void;
}

/**
 * Ephemeral editor state: replaces the `sitebuilder:agentic-reference`
 * document CustomEvent AgenticPreview used to dispatch, and FloatingPanel /
 * composer.tsx used to listen for independently.
 */
export const useAgenticReferenceStore = create<AgenticReferenceState>((set) => ({
  reference: null,
  setReference: (reference) => set({ reference }),
  clearReference: () => set({ reference: null }),
}));
