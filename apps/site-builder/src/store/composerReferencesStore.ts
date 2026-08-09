import { create } from "zustand";

export type ComposerNodeReference = { id: string; label: string };

interface ComposerReferencesState {
  /** Node references attached to the composer's next outgoing message — rendered as removable chips, not as raw directive text, so the textarea stays plain. */
  references: ComposerNodeReference[];
  addReferences: (refs: ComposerNodeReference[]) => void;
  removeReference: (id: string) => void;
  clearReferences: () => void;
}

export const useComposerReferencesStore = create<ComposerReferencesState>((set) => ({
  references: [],
  addReferences: (refs) =>
    set((state) => ({
      references: [
        ...state.references,
        ...refs.filter((ref) => !state.references.some((existing) => existing.id === ref.id)),
      ],
    })),
  removeReference: (id) =>
    set((state) => ({ references: state.references.filter((ref) => ref.id !== id) })),
  clearReferences: () => set({ references: [] }),
}));
