import { create } from "zustand";

interface ChatHighlight {
  revision: number;
  /** Element ids to flash, keyed by page id. */
  elementIds: Record<string, string[]>;
}

interface AgenticChangeHighlightState {
  byChat: Record<string, ChatHighlight>;
  setChanged: (chatId: string, revision: number, elementIds: Record<string, string[]>) => void;
  /**
   * One-shot per (chatId, revision, pageId): returns the ids to flash and
   * removes just that page's entry, so navigating back to an already-
   * flashed page later doesn't replay it. Returns an empty array if the
   * stored entry is for a different (stale or newer) revision.
   */
  consume: (chatId: string, revision: number, pageId: string) => string[];
}

/**
 * Ephemeral, per-chat signal carrying an agent run's changed-element ids
 * from the live "agentic-revision" SSE event to AgenticPreview's iframe
 * handshake. Not derived from AgenticRevision.changedElementIds after the
 * fact — that field is intentionally not persisted (see agenticProjectService.ts),
 * so it must be captured here synchronously off the live event or it's gone.
 */
export const useAgenticChangeHighlightStore = create<AgenticChangeHighlightState>((set, get) => ({
  byChat: {},
  setChanged: (chatId, revision, elementIds) =>
    set((state) => ({ byChat: { ...state.byChat, [chatId]: { revision, elementIds } } })),
  consume: (chatId, revision, pageId) => {
    const entry = get().byChat[chatId];
    if (!entry || entry.revision !== revision) return [];
    const ids = entry.elementIds[pageId] ?? [];
    if (ids.length) {
      const elementIds = Object.fromEntries(
        Object.entries(entry.elementIds).filter(([id]) => id !== pageId),
      );
      set((state) => ({ byChat: { ...state.byChat, [chatId]: { revision, elementIds } } }));
    }
    return ids;
  },
}));
