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
  /** An approved onboarding brief waiting for the regular generation runtime. */
  pendingInitialPrompt?: string;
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
  scheduleInitialGeneration: (sessionId: string, prompt: string) => void;
  consumeInitialGeneration: (sessionId: string) => string | undefined;
  /**
   * Adds a local session for any server chat not already represented here
   * (matched by `apiChatId`) — e.g. one created in a different browser, or
   * seeded directly against the API. SQLite (via `apps/api`) is canonical
   * for a chat's existence, title, and agentic revisions; the browser-local
   * message transcript is not persisted server-side, so a hydrated session
   * starts with an empty one rather than fabricating history. Never
   * overwrites a session already known locally, to avoid clobbering
   * in-progress local edits.
   */
  hydrateFromServer: (chats: RemoteChat[]) => void;
}

export interface RemoteChat {
  id: string;
  title: string;
  mode: GenerationMode;
  agentic?: AgenticArtifact;
  createdAt: string;
  updatedAt: string;
}

/** Merges a patch into a session and bumps its `updatedAt` — the shape every mutator below applies. */
function touch<T extends Partial<Session>>(session: Session, patch: T): Session & T {
  return { ...session, ...patch, updatedAt: Date.now() };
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
          return { sessions: { ...state.sessions, [id]: touch(session, { title }) } };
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
          return { sessions: { ...state.sessions, [sessionId]: touch(session, { messages: [...session.messages, chatMessage] }) } };
        });
        return chatMessage;
      },

      setMessages: (sessionId, messages) => {
        set((state) => {
          const session = state.sessions[sessionId];
          if (!session) return state;
          return { sessions: { ...state.sessions, [sessionId]: touch(session, { messages }) } };
        });
      },

      updateMessageContent: (sessionId, messageId, content) => {
        set((state) => {
          const session = state.sessions[sessionId];
          if (!session) return state;
          const messages = session.messages.map((message) =>
            message.id === messageId ? { ...message, content } : message,
          );
          return { sessions: { ...state.sessions, [sessionId]: touch(session, { messages }) } };
        });
      },

      updateMessageReasoning: (sessionId, messageId, reasoning, status) => {
        set((state) => {
          const session = state.sessions[sessionId];
          if (!session) return state;
          const messages = session.messages.map((message) =>
            message.id === messageId
              ? { ...message, reasoning, reasoningStatus: status }
              : message,
          );
          return { sessions: { ...state.sessions, [sessionId]: touch(session, { messages }) } };
        });
      },

      setMessageError: (sessionId, messageId, error) => {
        set((state) => {
          const session = state.sessions[sessionId];
          if (!session) return state;
          const messages = session.messages.map((message) =>
            message.id === messageId ? { ...message, error } : message,
          );
          return { sessions: { ...state.sessions, [sessionId]: touch(session, { messages }) } };
        });
      },

      setMessageSuggestions: (sessionId, messageId, suggestions) => {
        set((state) => {
          const session = state.sessions[sessionId];
          if (!session) return state;
          const messages = session.messages.map((message) =>
            message.id === messageId ? { ...message, suggestions } : message,
          );
          return { sessions: { ...state.sessions, [sessionId]: touch(session, { messages }) } };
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
          const messages = session.messages.map((message) =>
            message.id === messageId
              ? {
                  ...message,
                  generationEvents: [...(message.generationEvents ?? []), generationEvent],
                }
              : message,
          );
          return { sessions: { ...state.sessions, [sessionId]: touch(session, { messages }) } };
        });
      },

      finishGeneration: (sessionId, messageId, status, label) => {
        set((state) => {
          const session = state.sessions[sessionId];
          if (!session) return state;
          const messages = session.messages.map((message) =>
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
          );
          return { sessions: { ...state.sessions, [sessionId]: touch(session, { messages }) } };
        });
      },

      updateSite: (sessionId, updater) => {
        set((state) => {
          const session = state.sessions[sessionId];
          if (!session) return state;
          return { sessions: { ...state.sessions, [sessionId]: touch(session, { site: updater(session.site) }) } };
        });
      },

      setGenerationMode: (sessionId, generationMode) => {
        set((state) => {
          const session = state.sessions[sessionId];
          if (!session) return state;
          return { sessions: { ...state.sessions, [sessionId]: touch(session, { generationMode }) } };
        });
      },

      setApiChatId: (sessionId, apiChatId) => {
        set((state) => {
          const session = state.sessions[sessionId];
          if (!session) return state;
          return { sessions: { ...state.sessions, [sessionId]: touch(session, { apiChatId }) } };
        });
      },

      setAgenticArtifact: (sessionId, agentic, apiChatId) => {
        set((state) => {
          const session = state.sessions[sessionId];
          if (!session) return state;
          return { sessions: { ...state.sessions, [sessionId]: touch(session, { agentic, apiChatId: apiChatId ?? session.apiChatId }) } };
        });
      },

      scheduleInitialGeneration: (sessionId, prompt) => {
        set((state) => {
          const session = state.sessions[sessionId];
          if (!session || session.pendingInitialPrompt || session.messages.length > 0) return state;
          return { sessions: { ...state.sessions, [sessionId]: touch(session, { pendingInitialPrompt: prompt }) } };
        });
      },

      // Clear synchronously before the async runtime starts. This is the
      // exactly-once boundary if React remounts while a first draft is running.
      consumeInitialGeneration: (sessionId) => {
        const prompt = get().sessions[sessionId]?.pendingInitialPrompt;
        if (!prompt) return undefined;
        set((state) => {
          const session = state.sessions[sessionId];
          if (!session) return state;
          const { pendingInitialPrompt: _pendingInitialPrompt, ...sessionWithoutPending } = session;
          return { sessions: { ...state.sessions, [sessionId]: touch(sessionWithoutPending, {}) } };
        });
        return prompt;
      },

      hydrateFromServer: (chats) => {
        set((state) => {
          const knownApiChatIds = new Set(
            Object.values(state.sessions).map((session) => session.apiChatId).filter((id): id is string => Boolean(id)),
          );
          const additions: Record<string, Session> = {};
          for (const chat of chats) {
            if (knownApiChatIds.has(chat.id)) continue;
            const session = createSessionRecord(chat.title);
            additions[session.id] = {
              ...session,
              createdAt: Date.parse(chat.createdAt) || session.createdAt,
              updatedAt: Date.parse(chat.updatedAt) || session.updatedAt,
              generationMode: chat.mode,
              agentic: chat.agentic,
              apiChatId: chat.id,
            };
          }
          return Object.keys(additions).length === 0 ? state : { sessions: { ...state.sessions, ...additions } };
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
