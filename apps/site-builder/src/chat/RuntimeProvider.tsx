import { useCallback, useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from "react";
import {
  AssistantRuntimeProvider,
  createMessageQueue,
  useExternalStoreRuntime,
  WebSpeechDictationAdapter,
  type AppendMessage,
  type MessageQueueController,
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
  content: [
    ...(message.reasoning
      ? [{
          type: "reasoning" as const,
          text: message.reasoning,
          status: { type: message.reasoningStatus === "running" ? "running" as const : "complete" as const },
        }]
      : []),
    { type: "text", text: message.content },
  ],
  createdAt: new Date(message.createdAt),
  // Drives MessagePrimitive.Error/ErrorPrimitive.Message (see thread.tsx's
  // MessageError) — they only render for status.type "incomplete" with
  // reason "error", so a cancelled turn (which sets no `error`) deliberately
  // stays outside this and shows only its plain "Generation cancelled."
  // content, not the red error box.
  ...(message.error
    ? { status: { type: "incomplete" as const, reason: "error" as const, error: message.error } }
    : {}),
});

// Shown until the first section streams in — real per-section progress
// (each one popping into the preview fully-formed) is the glass-wall
// signal after that.
const INITIAL_STATUS = "Thinking…";

// A stable empty-array identity so the `suggestions` useMemo below doesn't
// invalidate on every render when there are none.
const EMPTY_SUGGESTIONS: { prompt: string }[] = [];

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
  const updateMessageReasoning = useSessionsStore(
    (state) => state.updateMessageReasoning,
  );
  const setMessageError = useSessionsStore((state) => state.setMessageError);
  const setMessageSuggestions = useSessionsStore((state) => state.setMessageSuggestions);
  // ThreadFollowupSuggestions reads thread.suggestions, a single thread-level
  // array — not message-scoped — so this derives it from whichever message is
  // currently last. A fresh user message (no suggestions) or a mid-run
  // assistant placeholder naturally clears it; AuiIf also hides the row
  // entirely while running, so a stale array here never surfaces mid-stream.
  // Selected as the raw string[] (a stable reference, only reassigned by
  // setMessageSuggestions) and mapped to `{prompt}[]` in a separate useMemo —
  // mapping directly inside the Zustand selector would return a new array
  // identity every render and defeat its change-detection entirely.
  const latestSuggestions = useSessionsStore((state) => {
    const lastMessage = sessionId
      ? state.sessions[sessionId]?.messages.at(-1)
      : undefined;
    return lastMessage?.suggestions;
  });
  const suggestions = useMemo(
    () => latestSuggestions?.map((prompt) => ({ prompt })) ?? EMPTY_SUGGESTIONS,
    [latestSuggestions],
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
  // A queued/steering turn is dispatched by the queue library itself, outside
  // any React event handler, so it needs a ref to always call the latest
  // `runTurn` closure rather than one captured when the queue was created.
  const runTurnRef = useRef<(message: AppendMessage) => Promise<void>>(async () => {});
  const queueControllerRef = useRef<MessageQueueController | null>(null);
  if (!queueControllerRef.current) {
    queueControllerRef.current = createMessageQueue({
      run: (message) => {
        void runTurnRef.current(message);
      },
      cancel: () => abortRef.current?.abort(),
    });
  }
  const queueController = queueControllerRef.current;
  useEffect(() => {
    // Queued items resolve against whichever session is active when they
    // dequeue, not when they were queued. Rather than misattribute a queued
    // message to the session the user has switched to, drop it.
    return () => queueController.clear();
  }, [sessionId, queueController]);
  // useExternalStoreRuntime only re-syncs the rendered queue list when
  // RuntimeProvider itself re-renders (e.g. a Zustand-driven message
  // update). A queue mutation that doesn't also touch Zustand — removing or
  // reordering a queued item — still mutates the adapter correctly, but
  // leaves the rendered list stale until some unrelated re-render happens
  // to pass a fresh snapshot through. Force one directly on every mutation.
  const [, forceQueueRerender] = useReducer((count: number) => count + 1, 0);
  useEffect(
    () => queueController.subscribe(() => forceQueueRerender()),
    [queueController, forceQueueRerender],
  );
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
    queueController.notifyBusy();
    try {
      let apiChatId = session.apiChatId;
      if (!apiChatId) {
        // Route through the activity log, not message.content — a lingering
        // "Creating a server-backed project…" headline reads as stuck once
        // later steps have long since appended below it. Keeping content at
        // INITIAL_STATUS the whole run (same as structured mode) and letting
        // the log carry all step detail avoids that.
        appendGenerationEvent(sessionId, assistantMessage.id, { type: "status", status: "complete", label: "Creating a server-backed project" });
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
          // a replacement for the last one. appendGenerationEvent is what keeps
          // the whole run inspectable; message.content must stay untouched here
          // — updateMessageContent wholesale-replaces it, so calling it per
          // event would wipe whatever the previous step showed instead of
          // accumulating a log. (Reverted a second time — see RuntimeProvider
          // git history/PR discussion if this keeps recurring: another
          // concurrent edit reintroduced the per-event updateMessageContent
          // call this comment now warns against.)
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
      if (cancelled) {
        updateMessageContent(sessionId, assistantMessage.id, "Generation cancelled.");
      } else {
        // Keep the message body short and let ErrorPrimitive (MessageError,
        // thread.tsx) carry the technical detail via `status.error` below —
        // otherwise the same error text would render twice.
        updateMessageContent(sessionId, assistantMessage.id, "I ran into a problem generating this.");
        setMessageError(sessionId, assistantMessage.id, error instanceof Error ? error.message : "Unknown error");
      }
      finishGeneration(sessionId, assistantMessage.id, "error", cancelled ? "Generation cancelled" : "Agentic generation failed");
    } finally {
      setIsRunning(false);
      abortRef.current = null;
      queueController.notifyIdle();
    }
  }, [addMessage, appendGenerationEvent, finishGeneration, queueController, sessionId, setAgenticArtifact, setApiChatId, setMessageError, updateMessageContent]);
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
      queueController.notifyBusy();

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
          onReasoning: (text, status) => updateMessageReasoning(sessionId, assistantMessage.id, text, status),
          setFinalMessage: (text, title, suggestions) => {
            updateMessageContent(sessionId, assistantMessage.id, text);
            if (suggestions?.length) setMessageSuggestions(sessionId, assistantMessage.id, suggestions);
            finishGeneration(sessionId, assistantMessage.id, "complete", "Response ready");
            if (title) renameSession(sessionId, title);
          },
        });
      } catch (error) {
        if (!(error instanceof DOMException && error.name === "AbortError")) {
          // Keep the message body short and let ErrorPrimitive (MessageError,
          // thread.tsx) carry the technical detail via `status.error` below —
          // otherwise the same error text would render twice.
          updateMessageContent(sessionId, assistantMessage.id, "I ran into a problem generating this.");
          setMessageError(sessionId, assistantMessage.id, error instanceof Error ? error.message : "Unknown error");
          finishGeneration(sessionId, assistantMessage.id, "error", "Generation failed");
        } else {
          finishGeneration(sessionId, assistantMessage.id, "error", "Generation cancelled");
        }
      } finally {
        setIsRunning(false);
        abortRef.current = null;
        queueController.notifyIdle();
      }
    },
    [
      sessionId,
      addMessage,
      updateMessageContent,
      updateMessageReasoning,
      setMessageError,
      setMessageSuggestions,
      appendGenerationEvent,
      finishGeneration,
      queueController,
      updateSite,
      renameSession,
      modelId,
    ],
  );

  const runTurn = useCallback(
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
  runTurnRef.current = runTurn;

  const onReload = useCallback(
    async (parentId: string | null) => {
      if (!sessionId || !parentId) return;
      const message = useSessionsStore.getState().sessions[sessionId]?.messages.find((item) => item.id === parentId);
      if (!message || message.role !== "user") return;
      await runTurn({
        role: "user",
        content: [{ type: "text", text: message.content }],
        parentId: null,
        sourceId: message.id,
        runConfig: undefined,
        createdAt: new Date(),
        metadata: { custom: {} },
      });
    },
    [sessionId, runTurn],
  );

  const onCancel = useCallback(async () => {
    // Freeze the queue before aborting so a plain Stop doesn't silently
    // auto-run whatever the user has queued next — only an explicit
    // send/steer should resume draining it.
    queueController.notifyCancelled();
    abortRef.current?.abort();
  }, [queueController]);

  const runtime = useExternalStoreRuntime({
    isRunning,
    messages,
    convertMessage,
    onNew: runTurn,
    onEdit: runTurn,
    onReload,
    onCancel,
    queue: queueController.adapter,
    suggestions,
    adapters: dictationAdapter ? { dictation: dictationAdapter } : undefined,
  });

  return (
    <AssistantRuntimeProvider runtime={runtime}>
      {children}
    </AssistantRuntimeProvider>
  );
}
