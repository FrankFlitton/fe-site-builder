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
import { useMarketingBriefStore } from "@/store/marketingBriefStore";
import { apiClient } from "@/api/client";
import {
  createSiteTheme,
  isBrandCapsuleMeaningful,
  mergeThemeOverrides,
  toBrandCapsule,
} from "@fe-site-builder/schema";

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

// Generation-activity labels render on one line next to a status dot, so a
// multi-sentence agent message gets a short label here; the full text still
// lands in `detail`, which the activity row expands to show.
function agenticActivityLabel(text: string): string {
  const firstLine = text.split("\n").find((line) => line.trim().length > 0)?.trim() ?? text;
  return firstLine.length > 100 ? `${firstLine.slice(0, 97)}…` : firstLine;
}

export function RuntimeProvider({ children }: { children: ReactNode }) {
  const sessionId = useSessionsStore((state) => state.activeSessionId);
  const messages = useSessionsStore((state) =>
    sessionId ? (state.sessions[sessionId]?.messages ?? []) : [],
  );
  const addMessage = useSessionsStore((state) => state.addMessage);
  const setMessages = useSessionsStore((state) => state.setMessages);
  const updateMessageContent = useSessionsStore(
    (state) => state.updateMessageContent,
  );
  const appendGenerationEvent = useSessionsStore((state) => state.appendGenerationEvent);
  const finishGeneration = useSessionsStore((state) => state.finishGeneration);
  const updateSite = useSessionsStore((state) => state.updateSite);
  const setApiChatId = useSessionsStore((state) => state.setApiChatId);
  const setAgenticArtifact = useSessionsStore((state) => state.setAgenticArtifact);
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
  const runAgenticPrompt = useCallback(async (input: string) => {
    if (!sessionId) return;
    const session = useSessionsStore.getState().sessions[sessionId];
    if (!session) return;
    const assistantMessage = addMessage(sessionId, { role: "assistant", content: INITIAL_STATUS });
    appendGenerationEvent(sessionId, assistantMessage.id, { type: "status", status: "running", label: "Preparing agentic project" });
    const controller = new AbortController();
    abortRef.current = controller;
    setIsRunning(true);
    try {
      let apiChatId = session.apiChatId;
      if (!apiChatId) {
        updateMessageContent(sessionId, assistantMessage.id, "Creating a server-backed project…");
        const remote = await apiClient.createChat(session.title, "agentic");
        apiChatId = remote.id;
        setApiChatId(sessionId, apiChatId);
      }
      // SQLite is canonical for the agentic path. The API reloads this record
      // below, immediately before invoking Claude, rather than trusting a
      // browser-supplied generation prompt as the source of business facts.
      await apiClient.saveBusinessContext(useBrandStore.getState().profile);
      await apiClient.generate(apiChatId, input, session.agentic?.activeRevision, controller.signal, (event) => {
        if ((event.type === "status" || event.type === "message") && typeof (event.data as { text?: unknown }).text === "string") {
          const text = (event.data as { text: string }).text;
          // Every status/message event is a distinct step the agent took, not
          // a replacement for the last one — append to the visible log so the
          // whole run stays inspectable, instead of only ever showing the
          // most recent line.
          updateMessageContent(sessionId, assistantMessage.id, text);
          appendGenerationEvent(sessionId, assistantMessage.id, { type: "status", status: "complete", label: agenticActivityLabel(text), detail: text });
        }
        if (event.type === "agentic-revision") {
          void apiClient.getChat(apiChatId).then((remote) => {
            if (remote.agentic) setAgenticArtifact(sessionId, remote.agentic, apiChatId);
          });
        }
      });
      const remote = await apiClient.getChat(apiChatId);
      if (remote.agentic) setAgenticArtifact(sessionId, remote.agentic, apiChatId);
      updateMessageContent(sessionId, assistantMessage.id, "Your agentic HTML site is ready to review.");
      finishGeneration(sessionId, assistantMessage.id, "complete", "Agentic revision ready");
    } catch (error) {
      const cancelled = error instanceof DOMException && error.name === "AbortError";
      updateMessageContent(sessionId, assistantMessage.id, cancelled ? "Generation cancelled." : `I ran into a problem: ${error instanceof Error ? error.message : "unknown error"}`);
      finishGeneration(sessionId, assistantMessage.id, "error", cancelled ? "Generation cancelled" : "Agentic generation failed");
    } finally {
      setIsRunning(false);
      abortRef.current = null;
    }
  }, [addMessage, appendGenerationEvent, finishGeneration, sessionId, setAgenticArtifact, setApiChatId, updateMessageContent]);
  const runPrompt = useCallback(
    async (input: string, history: ChatMessageInput[], targetSectionId?: string) => {
      if (!sessionId) return;
      const siteBefore = structuredClone(useSessionsStore.getState().sessions[sessionId]?.site);
      if (!siteBefore) return;
      const targetSection = targetSectionId
        ? siteBefore.pages[0]?.sections.find((section) => section.id === targetSectionId)
        : undefined;
      const brandCapsule = toBrandCapsule(useBrandStore.getState().profile);
      const brandContext = isBrandCapsuleMeaningful(brandCapsule)
        ? `\n\nBrand profile (JSON):\n${JSON.stringify(brandCapsule)}`
        : "";
      const assistantMessage = addMessage(sessionId, {
        role: "assistant",
        content: INITIAL_STATUS,
        siteBefore,
        targetSectionId: targetSection?.id,
      });
      appendGenerationEvent(sessionId, assistantMessage.id, {
        type: "status",
        status: "running",
        label: "Thinking through the request",
      });

      const controller = new AbortController();
      abortRef.current = controller;
      setIsRunning(true);

      try {
        await runGeneration(controller.signal, {
          streamChat: (signal) => {
            const currentSite = useSessionsStore.getState().sessions[sessionId]?.site;
            const currentSections = currentSite?.pages[0]?.sections ?? [];
            const scopedContext = targetSection
              ? `\n\nScoped edit target (JSON):\n${JSON.stringify(targetSection)}\n\nThis is a scoped edit. Return ONLY this section with the same id (${targetSection.id}) if it changes. Do not return, add, remove, or modify any other section.`
              : "";
            return streamChat(modelId, [
              { role: "system", content: SYSTEM_PROMPT },
              ...history,
              {
                role: "user",
                content: `Current page theme (JSON):\n${JSON.stringify(currentSite?.theme)}\n\nCurrent page sections (JSON):\n${JSON.stringify(currentSections)}${brandContext}${scopedContext}\n\nInstruction: ${input}`,
              },
            ], signal);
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
          onActivity: (event) => appendGenerationEvent(sessionId, assistantMessage.id, event),
          applyTheme: (patch) => {
            updateSite(sessionId, (site) => {
              const { themeId, ...override } = patch;
              return {
                ...site,
                theme: themeId ? createSiteTheme(themeId) : site.theme,
                themeOverride: mergeThemeOverrides(
                  themeId ? undefined : site.themeOverride,
                  override,
                ),
              };
            });
          },
          allowedSectionId: targetSection?.id,
          setStatus: (text) => updateMessageContent(sessionId, assistantMessage.id, text),
          setFinalMessage: (text, title) => {
            updateMessageContent(sessionId, assistantMessage.id, text);
            finishGeneration(sessionId, assistantMessage.id, "complete", "Response ready");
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
          finishGeneration(sessionId, assistantMessage.id, "error", "Generation failed");
        } else {
          finishGeneration(sessionId, assistantMessage.id, "error", "Generation cancelled");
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
      appendGenerationEvent,
      finishGeneration,
      updateSite,
      renameSession,
      modelId,
    ],
  );

  const onNew = useCallback(
    async (message: AppendMessage) => {
      if (!sessionId) return;
      if (message.content[0]?.type !== "text") {
        throw new Error("Only text messages are supported right now");
      }
      const input = message.content[0].text;
      const session = useSessionsStore.getState().sessions[sessionId];
      if (!session) return;

      let historyMessages = session.messages;
      let targetSectionId = useSelectionStore.getState().consumeAssistantTarget() ?? undefined;
      if (message.sourceId) {
        const sourceIndex = session.messages.findIndex((item) => item.id === message.sourceId);
        const source = session.messages[sourceIndex];
        if (sourceIndex === -1 || source?.role !== "user") return;
        const generated = session.messages.slice(sourceIndex + 1).find((item) => item.role === "assistant");
        if (generated?.siteBefore) updateSite(sessionId, () => structuredClone(generated.siteBefore!));
        historyMessages = session.messages.slice(0, sourceIndex);
        targetSectionId = generated?.targetSectionId;
        setMessages(sessionId, historyMessages);
      }

      const history: ChatMessageInput[] = historyMessages.map((item) => ({
        role: item.role,
        content: item.content,
      }));
      addMessage(sessionId, { role: "user", content: input });
      useMarketingBriefStore.getState().clearBrief();
      if ((session.generationMode ?? "structured") === "agentic") {
        await runAgenticPrompt(input);
        return;
      }
      await runPrompt(input, history, targetSectionId);
    },
    [sessionId, addMessage, setMessages, updateSite, runAgenticPrompt, runPrompt],
  );

  const onReload = useCallback(
    async (parentId: string | null) => {
      if (!sessionId || !parentId) return;
      const message = useSessionsStore.getState().sessions[sessionId]?.messages.find((item) => item.id === parentId);
      if (!message || message.role !== "user") return;
      await onNew({
        role: "user",
        content: [{ type: "text", text: message.content }],
        parentId: null,
        sourceId: message.id,
        runConfig: undefined,
        createdAt: new Date(),
        metadata: { custom: {} },
      });
    },
    [sessionId, onNew],
  );

  const onCancel = useCallback(async () => {
    abortRef.current?.abort();
  }, []);

  const runtime = useExternalStoreRuntime({
    isRunning,
    messages,
    convertMessage,
    onNew,
    onEdit: onNew,
    onReload,
    onCancel,
    adapters: dictationAdapter ? { dictation: dictationAdapter } : undefined,
  });

  return (
    <AssistantRuntimeProvider runtime={runtime}>
      {children}
    </AssistantRuntimeProvider>
  );
}
