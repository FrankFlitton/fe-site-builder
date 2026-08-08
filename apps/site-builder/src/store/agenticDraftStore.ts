import { create } from "zustand";

type ChatDraftState = {
  active: boolean;
  reloadKey: number;
  promotedRevision?: number;
};

interface AgenticDraftState {
  byChat: Record<string, ChatDraftState>;
  startDraft: (chatId: string) => void;
  bumpDraft: (chatId: string) => void;
  endDraft: (chatId: string, promotedRevision?: number) => void;
  clearPromotedRevision: (chatId: string) => void;
}

/**
 * Ephemeral, per-chat draft-generation status. Replaces the
 * `sitebuilder:agentic-generation-start`/`-draft-update`/`-generation-end`
 * document CustomEvents RuntimeProvider used to dispatch while streaming a
 * generation, and AgenticPreview used to listen for.
 */
export const useAgenticDraftStore = create<AgenticDraftState>((set, get) => ({
  byChat: {},
  startDraft: (chatId) =>
    set((state) => ({
      byChat: {
        ...state.byChat,
        [chatId]: { active: true, reloadKey: (state.byChat[chatId]?.reloadKey ?? 0) + 1, promotedRevision: undefined },
      },
    })),
  bumpDraft: (chatId) =>
    set((state) => {
      const current = state.byChat[chatId];
      if (!current) return state;
      return { byChat: { ...state.byChat, [chatId]: { ...current, reloadKey: current.reloadKey + 1 } } };
    }),
  endDraft: (chatId, promotedRevision) =>
    set((state) => {
      const current = state.byChat[chatId] ?? { active: true, reloadKey: 0 };
      const isValidRevision = Number.isSafeInteger(promotedRevision) && promotedRevision! > 0;
      return {
        byChat: {
          ...state.byChat,
          [chatId]: isValidRevision
            ? { ...current, promotedRevision }
            : { ...current, active: false },
        },
      };
    }),
  clearPromotedRevision: (chatId) => {
    const current = get().byChat[chatId];
    if (!current) return;
    set((state) => ({
      byChat: { ...state.byChat, [chatId]: { ...current, active: false, promotedRevision: undefined } },
    }));
  },
}));
