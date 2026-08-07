import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import {
  createEmptySite,
  createNodeId,
  type SiteDocument,
} from "@fe-site-builder/schema";

export interface ChatMessage {
  id: string;
  role: "user" | "assistant" | "system";
  content: string;
  createdAt: number;
}

export interface Session {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  messages: ChatMessage[];
  site: SiteDocument;
}

interface SessionsState {
  sessions: Record<string, Session>;
  activeSessionId: string | null;
  createSession: (title?: string) => string;
  deleteSession: (id: string) => void;
  setActiveSession: (id: string) => void;
  renameSession: (id: string, title: string) => void;
  addMessage: (
    sessionId: string,
    message: Pick<ChatMessage, "role" | "content">,
  ) => ChatMessage;
  setMessages: (sessionId: string, messages: ChatMessage[]) => void;
  updateMessageContent: (
    sessionId: string,
    messageId: string,
    content: string,
  ) => void;
  updateSite: (
    sessionId: string,
    updater: (site: SiteDocument) => SiteDocument,
  ) => void;
}

function createSessionRecord(title: string): Session {
  const now = Date.now();
  return {
    id: createNodeId("session"),
    title,
    createdAt: now,
    updatedAt: now,
    messages: [],
    site: createEmptySite(),
  };
}

export const useSessionsStore = create<SessionsState>()(
  persist(
    (set, get) => ({
      sessions: {},
      activeSessionId: null,

      createSession: (title = "Untitled site") => {
        const session = createSessionRecord(title);
        set((state) => ({
          sessions: { ...state.sessions, [session.id]: session },
          activeSessionId: session.id,
        }));
        return session.id;
      },

      deleteSession: (id) => {
        set((state) => {
          const rest = { ...state.sessions };
          delete rest[id];
          const activeSessionId =
            state.activeSessionId === id
              ? (Object.keys(rest)[0] ?? null)
              : state.activeSessionId;
          return { sessions: rest, activeSessionId };
        });
      },

      setActiveSession: (id) => {
        if (!get().sessions[id]) return;
        set({ activeSessionId: id });
      },

      renameSession: (id, title) => {
        set((state) => {
          const session = state.sessions[id];
          if (!session) return state;
          return {
            sessions: {
              ...state.sessions,
              [id]: { ...session, title, updatedAt: Date.now() },
            },
          };
        });
      },

      addMessage: (sessionId, message) => {
        const chatMessage: ChatMessage = {
          id: createNodeId("msg"),
          createdAt: Date.now(),
          ...message,
        };
        set((state) => {
          const session = state.sessions[sessionId];
          if (!session) return state;
          return {
            sessions: {
              ...state.sessions,
              [sessionId]: {
                ...session,
                messages: [...session.messages, chatMessage],
                updatedAt: Date.now(),
              },
            },
          };
        });
        return chatMessage;
      },

      setMessages: (sessionId, messages) => {
        set((state) => {
          const session = state.sessions[sessionId];
          if (!session) return state;
          return {
            sessions: {
              ...state.sessions,
              [sessionId]: { ...session, messages, updatedAt: Date.now() },
            },
          };
        });
      },

      updateMessageContent: (sessionId, messageId, content) => {
        set((state) => {
          const session = state.sessions[sessionId];
          if (!session) return state;
          return {
            sessions: {
              ...state.sessions,
              [sessionId]: {
                ...session,
                messages: session.messages.map((message) =>
                  message.id === messageId ? { ...message, content } : message,
                ),
                updatedAt: Date.now(),
              },
            },
          };
        });
      },

      updateSite: (sessionId, updater) => {
        set((state) => {
          const session = state.sessions[sessionId];
          if (!session) return state;
          return {
            sessions: {
              ...state.sessions,
              [sessionId]: {
                ...session,
                site: updater(session.site),
                updatedAt: Date.now(),
              },
            },
          };
        });
      },
    }),
    {
      name: "fe-site-builder.sessions",
      storage: createJSONStorage(() => localStorage),
      // v2: SiteNode/type/props/children -> SectionNode/kind/variant/content,
      // and ThemeOverride -> the semantic SiteTheme (theme.color etc.). Older
      // persisted documents don't match either shape, so a version bump with
      // no migrate function discards them rather than crashing the renderer.
      version: 2,
    },
  ),
);
