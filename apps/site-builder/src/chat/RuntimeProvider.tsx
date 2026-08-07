import { useCallback, useMemo, useRef, useState, type ReactNode } from "react";
import {
  AssistantRuntimeProvider,
  useExternalStoreRuntime,
  WebSpeechDictationAdapter,
  type AppendMessage,
  type ThreadMessageLike,
} from "@assistant-ui/react";
import { useSessionsStore, type ChatMessage } from "@/store/sessions";
import { useModelStore } from "@/store/modelStore";
import { useBrandStore } from "@/store/brandStore";
import { useSelectionStore } from "@/store/selectionStore";
import { streamChat, type ChatMessageInput } from "@/llm/client";
import { SYSTEM_PROMPT } from "@/llm/systemPrompt";
import { runGeneration } from "@/chat/runGeneration";
import { isBrandCapsuleMeaningful, toBrandCapsule } from "@fe-site-builder/schema";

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
  const dictationAdapter = useMemo(
    () =>
      WebSpeechDictationAdapter.isSupported()
        ? new WebSpeechDictationAdapter()
        : undefined,
    [],
  );
  const onNew = useCallback(
    async (message: AppendMessage) => {
      if (!sessionId) return;
      if (message.content[0]?.type !== "text") {
        throw new Error("Only text messages are supported right now");
      }
      const input = message.content[0].text;
      const targetSectionId = useSelectionStore.getState().consumeAssistantTarget();
      const targetSection = targetSectionId
        ? useSessionsStore.getState().sessions[sessionId]?.site.pages[0]?.sections.find((section) => section.id === targetSectionId)
        : undefined;

      // Snapshot conversation before adding this turn, so the model gets
      // clean history (no raw JSON blobs) — page state is re-read fresh
      // per attempt inside runGeneration, not snapshotted here.
      const priorSession = useSessionsStore.getState().sessions[sessionId]!;
      const history: ChatMessageInput[] = priorSession.messages.map((m) => ({
        role: m.role,
        content: m.content,
      }));

      const brandCapsule = toBrandCapsule(useBrandStore.getState().profile);
      const brandContext = isBrandCapsuleMeaningful(brandCapsule)
        ? `\n\nBrand profile (JSON):\n${JSON.stringify(brandCapsule)}`
        : "";

      addMessage(sessionId, { role: "user", content: input });

      const assistantMessage = addMessage(sessionId, {
        role: "assistant",
        content: INITIAL_STATUS,
      });

      const controller = new AbortController();
      abortRef.current = controller;
      setIsRunning(true);

      try {
        await runGeneration(controller.signal, {
          streamChat: (signal) => {
            const currentSections =
              useSessionsStore.getState().sessions[sessionId]?.site.pages[0]?.sections ?? [];
            const scopedContext = targetSection
              ? `\n\nScoped edit target (JSON):\n${JSON.stringify(targetSection)}\n\nThis is a scoped edit. Return ONLY this section with the same id (${targetSection.id}) if it changes. Do not return, add, remove, or modify any other section.`
              : "";
            const requestMessages: ChatMessageInput[] = [
              { role: "system", content: SYSTEM_PROMPT },
              ...history,
              {
                role: "user",
                content: `Current page sections (JSON):\n${JSON.stringify(
                  currentSections,
                )}${brandContext}${scopedContext}\n\nInstruction: ${input}`,
              },
            ];
            return streamChat(modelId, requestMessages, signal);
          },
          getCurrentSections: () =>
            useSessionsStore.getState().sessions[sessionId]?.site.pages[0]?.sections ?? [],
          applySections: (sections) => {
            updateSite(sessionId, (site) => ({
              ...site,
              pages: site.pages.map((page, index) =>
                index === 0 ? { ...page, sections } : page,
              ),
            }));
          },
          applyBrand: (profile) => useBrandStore.getState().fillMissing(profile),
          allowedSectionId: targetSection?.id,
          setStatus: (text) => updateMessageContent(sessionId, assistantMessage.id, text),
          setFinalMessage: (text, title) => {
            updateMessageContent(sessionId, assistantMessage.id, text);
            if (title) renameSession(sessionId, title);
          },
        });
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
    [
      sessionId,
      addMessage,
      updateMessageContent,
      updateSite,
      renameSession,
      modelId,
    ],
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
    adapters: dictationAdapter ? { dictation: dictationAdapter } : undefined,
  });

  return (
    <AssistantRuntimeProvider runtime={runtime}>
      {children}
    </AssistantRuntimeProvider>
  );
}
