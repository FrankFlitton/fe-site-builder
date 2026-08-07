import { create } from "zustand";

export type SelectionMode = "off" | "select";

interface SelectionState {
  mode: SelectionMode;
  selectedSectionId: string | null;
  /** A one-shot target set by "Ask AI about this". It is consumed when sent. */
  pendingAssistantTargetId: string | null;
  setMode: (mode: SelectionMode) => void;
  select: (sectionId: string | null) => void;
  requestAssistantEdit: () => void;
  consumeAssistantTarget: () => string | null;
}

/** Ephemeral editor state: selection should never follow a user between sessions. */
export const useSelectionStore = create<SelectionState>((set, get) => ({
  mode: "select",
  selectedSectionId: null,
  pendingAssistantTargetId: null,
  setMode: (mode) =>
    set({ mode, selectedSectionId: mode === "off" ? null : get().selectedSectionId }),
  select: (selectedSectionId) => set({ selectedSectionId }),
  requestAssistantEdit: () =>
    set({ pendingAssistantTargetId: get().selectedSectionId }),
  consumeAssistantTarget: () => {
    const target = get().pendingAssistantTargetId;
    set({ pendingAssistantTargetId: null });
    return target;
  },
}));
