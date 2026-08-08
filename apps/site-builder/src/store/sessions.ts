import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import {
  createEmptySite,
  createNodeId,
  type AgenticArtifact,
  type GenerationMode,
  type SiteDocument,
} from "@fe-site-builder/schema";
import type {
  GenerationEvent,
  GenerationEventInput,
  GenerationEventStatus,
} from "@/chat/generationEvents";

export interface ChatMessage {
  id: string;
  role: "user" | "assistant" | "system";
  content: string;
  createdAt: number;
  /** Page state immediately before this assistant generation began. */
  siteBefore?: SiteDocument;
  /** Retains a scoped section target so an edit/retry keeps the same scope. */
  targetSectionId?: string;
  /** Streaming work applied during this assistant response. */
  generationEvents?: GenerationEvent[];
  /** Best-effort chain-of-thought text, when the model returned any. */
  reasoning?: string;
  reasoningStatus?: "running" | "complete";
  /** Set when this turn's generation failed; surfaced via ErrorPrimitive. */
  error?: string;
  /** Best-effort follow-up prompts for what to try next, surfaced via ThreadFollowupSuggestions. */
  suggestions?: string[];
}

export interface Session {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  messages: ChatMessage[];
  site: SiteDocument;
  /** Structured and agentic artifacts intentionally remain independent. */
  generationMode?: GenerationMode;
  agentic?: AgenticArtifact;
  /** Server UUID, once this optimistic local chat has been hydrated. */
  apiChatId?: string;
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
    message: Pick<ChatMessage, "role" | "content" | "siteBefore" | "targetSectionId">,
  ) => ChatMessage;
  setMessages: (sessionId: string, messages: ChatMessage[]) => void;
  updateMessageContent: (
    sessionId: string,
    messageId: string,
    content: string,
  ) => void;
  updateMessageReasoning: (
    sessionId: string,
    messageId: string,
    reasoning: string,
    status: "running" | "complete",
  ) => void;
  setMessageError: (
    sessionId: string,
    messageId: string,
    error: string,
  ) => void;
  setMessageSuggestions: (
    sessionId: string,
    messageId: string,
    suggestions: string[],
  ) => void;
  appendGenerationEvent: (
    sessionId: string,
    messageId: string,
    event: GenerationEventInput,
  ) => void;
  finishGeneration: (
    sessionId: string,
    messageId: string,
    status: Exclude<GenerationEventStatus, "running">,
    label?: string,
  ) => void;
  updateSite: (
    sessionId: string,
    updater: (site: SiteDocument) => SiteDocument,
  ) => void;
  setGenerationMode: (sessionId: string, mode: GenerationMode) => void;
  setApiChatId: (sessionId: string, apiChatId: string) => void;
  setAgenticArtifact: (sessionId: string, artifact: AgenticArtifact, apiChatId?: string) => void;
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
    generationMode: "agentic",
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

      updateMessageReasoning: (sessionId, messageId, reasoning, status) => {
        set((state) => {
          const session = state.sessions[sessionId];
          if (!session) return state;
          return {
            sessions: {
              ...state.sessions,
              [sessionId]: {
                ...session,
                messages: session.messages.map((message) =>
                  message.id === messageId
                    ? { ...message, reasoning, reasoningStatus: status }
                    : message,
                ),
                updatedAt: Date.now(),
              },
            },
          };
        });
      },

      setMessageError: (sessionId, messageId, error) => {
        set((state) => {
          const session = state.sessions[sessionId];
          if (!session) return state;
          return {
            sessions: {
              ...state.sessions,
              [sessionId]: {
                ...session,
                messages: session.messages.map((message) =>
                  message.id === messageId ? { ...message, error } : message,
                ),
                updatedAt: Date.now(),
              },
            },
          };
        });
      },

      setMessageSuggestions: (sessionId, messageId, suggestions) => {
        set((state) => {
          const session = state.sessions[sessionId];
          if (!session) return state;
          return {
            sessions: {
              ...state.sessions,
              [sessionId]: {
                ...session,
                messages: session.messages.map((message) =>
                  message.id === messageId ? { ...message, suggestions } : message,
                ),
                updatedAt: Date.now(),
              },
            },
          };
        });
      },

      appendGenerationEvent: (sessionId, messageId, event) => {
        const generationEvent: GenerationEvent = {
          id: createNodeId("generation"),
          createdAt: Date.now(),
          ...event,
        };
        set((state) => {
          const session = state.sessions[sessionId];
          if (!session) return state;
          return {
            sessions: {
              ...state.sessions,
              [sessionId]: {
                ...session,
                messages: session.messages.map((message) =>
                  message.id === messageId
                    ? {
                        ...message,
                        generationEvents: [...(message.generationEvents ?? []), generationEvent],
                      }
                    : message,
                ),
                updatedAt: Date.now(),
              },
            },
          };
        });
      },

      finishGeneration: (sessionId, messageId, status, label) => {
        set((state) => {
          const session = state.sessions[sessionId];
          if (!session) return state;
          return {
            sessions: {
              ...state.sessions,
              [sessionId]: {
                ...session,
                messages: session.messages.map((message) =>
                  message.id === messageId
                    ? {
                        ...message,
                        generationEvents: message.generationEvents?.map((event) =>
                          event.type === "status" && event.status === "running"
                            ? { ...event, status, label: label ?? event.label }
                            : event,
                        ),
                      }
                    : message,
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

      setGenerationMode: (sessionId, generationMode) => {
        set((state) => {
          const session = state.sessions[sessionId];
          if (!session) return state;
          return { sessions: { ...state.sessions, [sessionId]: { ...session, generationMode, updatedAt: Date.now() } } };
        });
      },

      setApiChatId: (sessionId, apiChatId) => {
        set((state) => {
          const session = state.sessions[sessionId];
          if (!session) return state;
          return { sessions: { ...state.sessions, [sessionId]: { ...session, apiChatId, updatedAt: Date.now() } } };
        });
      },

      setAgenticArtifact: (sessionId, agentic, apiChatId) => {
        set((state) => {
          const session = state.sessions[sessionId];
          if (!session) return state;
          return { sessions: { ...state.sessions, [sessionId]: { ...session, agentic, apiChatId: apiChatId ?? session.apiChatId, updatedAt: Date.now() } } };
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
