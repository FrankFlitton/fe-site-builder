import { useCallback, useRef, useState, type ReactNode } from "react";
import {
  AssistantRuntimeProvider,
  useExternalStoreRuntime,
  type AppendMessage,
  type ThreadMessageLike,
} from "@assistant-ui/react";
import { useSessionsStore, type ChatMessage } from "@/store/sessions";
import { useModelStore } from "@/store/modelStore";
import { streamChat, type ChatMessageInput } from "@/llm/client";
import { extractNextStreamItem } from "@/llm/parseSectionStream";
import { SYSTEM_PROMPT } from "@/llm/systemPrompt";
import type { SiteNode } from "@fe-site-builder/schema";

const convertMessage = (message: ChatMessage): ThreadMessageLike => ({
  id: message.id,
  role: message.role,
  content: [{ type: "text", text: message.content }],
  createdAt: new Date(message.createdAt),
});

// Shown until the first section streams in — real per-section progress
// (each one popping into the preview fully-formed) is the glass-wall
// signal after that.
const INITIAL_STATUS = "Thinking…";

export function RuntimeProvider({ children }: { children: ReactNode }) {
  const sessionId = useSessionsStore((state) => state.activeSessionId);
  const messages = useSessionsStore((state) =>
    sessionId ? (state.sessions[sessionId]?.messages ?? []) : [],
  );
  const addMessage = useSessionsStore((state) => state.addMessage);
  const updateMessageContent = useSessionsStore(
    (state) => state.updateMessageContent,
  );
  const updateSite = useSessionsStore((state) => state.updateSite);
  const renameSession = useSessionsStore((state) => state.renameSession);
  const modelId = useModelStore((state) => state.selectedModelId);
  const [isRunning, setIsRunning] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  const onNew = useCallback(
    async (message: AppendMessage) => {
      if (!sessionId) return;
      if (message.content[0]?.type !== "text") {
        throw new Error("Only text messages are supported right now");
      }
      const input = message.content[0].text;

      // Snapshot conversation + page state before adding this turn, so the
      // model gets clean history (no raw JSON blobs) plus fresh ground truth
      // for the page it's editing.
      const priorSession = useSessionsStore.getState().sessions[sessionId]!;
      const history: ChatMessageInput[] = priorSession.messages.map((m) => ({
        role: m.role,
        content: m.content,
      }));
      const currentSections = priorSession.site.pages[0]?.sections ?? [];

      addMessage(sessionId, { role: "user", content: input });

      const requestMessages: ChatMessageInput[] = [
        { role: "system", content: SYSTEM_PROMPT },
        ...history,
        {
          role: "user",
          content: `Current page sections (JSON):\n${JSON.stringify(
            currentSections,
          )}\n\nInstruction: ${input}`,
        },
      ];

      const assistantMessage = addMessage(sessionId, {
        role: "assistant",
        content: INITIAL_STATUS,
      });

      const controller = new AbortController();
      abortRef.current = controller;
      setIsRunning(true);

      try {
        let buffer = "";
        const sections: SiteNode[] = [];
        let sawMessage = false;

        for await (const chunk of streamChat(modelId, requestMessages, controller.signal)) {
          buffer += chunk;

          let extracted;
          while ((extracted = extractNextStreamItem(buffer))) {
            buffer = buffer.slice(extracted.consumed);
            const item = extracted.item;

            if (item.kind === "section") {
              const existingIndex = sections.findIndex((s) => s.id === item.node.id);
              if (existingIndex === -1) sections.push(item.node);
              else sections[existingIndex] = item.node;

              updateSite(sessionId, (site) => ({
                ...site,
                pages: site.pages.map((page, index) =>
                  index === 0 ? { ...page, sections: [...sections] } : page,
                ),
              }));
            } else {
              sawMessage = true;
              updateMessageContent(sessionId, assistantMessage.id, item.text);
              if (item.title) renameSession(sessionId, item.title);
            }
          }
        }

        if (!sawMessage) {
          if (sections.length === 0) {
            throw new Error("Model response didn't contain any page content.");
          }
          updateMessageContent(
            sessionId,
            assistantMessage.id,
            "Updated the page (the model didn't send a closing summary).",
          );
        }
      } catch (error) {
        if (!(error instanceof DOMException && error.name === "AbortError")) {
          updateMessageContent(
            sessionId,
            assistantMessage.id,
            `I ran into a problem: ${
              error instanceof Error ? error.message : "unknown error"
            }`,
          );
        }
      } finally {
        setIsRunning(false);
        abortRef.current = null;
      }
    },
    [sessionId, addMessage, updateMessageContent, updateSite, renameSession, modelId],
  );

  const onCancel = useCallback(async () => {
    abortRef.current?.abort();
  }, []);

  const runtime = useExternalStoreRuntime({
    isRunning,
    messages,
    convertMessage,
    onNew,
    onCancel,
  });

  return (
    <AssistantRuntimeProvider runtime={runtime}>
      {children}
    </AssistantRuntimeProvider>
  );
}
