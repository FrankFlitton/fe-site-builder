import { useCallback, useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from "react";
import {
  AssistantRuntimeProvider,
  createMessageQueue,
  useExternalStoreRuntime,
  WebSpeechDictationAdapter,
  type AppendMessage,
  type MessageQueueController,
} from "@assistant-ui/react";
import { useSessionsStore } from "@/store/sessions";
import { useModelStore } from "@/store/modelStore";
import { useBrandStore } from "@/store/brandStore";
import { useSelectionStore } from "@/store/selectionStore";
import { useChangeHighlightStore } from "@/store/changeHighlightStore";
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
import { convertMessage } from "@/chat/convertMessage";
import { useAgenticDraftStore } from "@/store/agenticDraftStore";
import { useAgenticChangeHighlightStore } from "@/store/agenticChangeHighlightStore";
import { agenticActivityDetail, agenticActivityLabel, agenticRevisionFromEvent, agenticTitleFromPrompt, withPromotedRevision } from "@/chat/agenticActivity";

// Shown until the first section streams in — real per-section progress
// (each one popping into the preview fully-formed) is the glass-wall
// signal after that.
const INITIAL_STATUS = "Thinking…";

// A stable empty-array identity so the `suggestions` useMemo below doesn't
// invalidate on every render when there are none.
const EMPTY_SUGGESTIONS: { prompt: string }[] = [];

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
    // True only on a chat's very first turn — later turns keep whatever
    // title is already set rather than re-guessing on every message.
    const isInitialTitleTurn = session.title === "Untitled site";
    // The approved business name (set during onboarding) is authoritative
    // when available; only guess from the raw prompt text as a fallback for
    // a freeform chat that skipped onboarding entirely. Corrected below,
    // once the agent's own manifest name is known, in case this guess (or a
    // skipped business name) was wrong.
    const brandName = useBrandStore.getState().profile.name?.trim();
    const nextTitle = isInitialTitleTurn ? (brandName || agenticTitleFromPrompt(input)) : session.title;
    if (nextTitle !== session.title) renameSession(sessionId, nextTitle);
    const assistantMessage = addMessage(sessionId, { role: "assistant", content: INITIAL_STATUS });
    // The activity row is the loading affordance; status and tool records
    // remain inspectable there, while visible agent narration stays in the
    // assistant's normal Markdown response.
    appendGenerationEvent(sessionId, assistantMessage.id, { type: "status", status: "running", label: "Building your site" });
    const controller = new AbortController();
    abortRef.current = controller;
    setIsRunning(true);
    queueController.notifyBusy();
    // Read by the finally block below to tell AgenticPreview the run is over,
    // even on an error/cancel path where apiChatId was resolved but the try
    // block never reached its normal end.
    let apiChatId: string | undefined = session.apiChatId;
    let promotedRevision: number | undefined;
    let manifestName: string | undefined;
    try {
      if (!apiChatId) {
        const remote = await apiClient.createChat(nextTitle, "agentic");
        apiChatId = remote.id;
        setApiChatId(sessionId, apiChatId);
      } else if (nextTitle !== session.title) {
        await apiClient.renameChat(apiChatId, nextTitle);
      }
      // A `const` alias so TS keeps the narrowed `string` type inside the
      // closures below — `apiChatId` itself stays `let` for the finally block.
      const resolvedChatId = apiChatId;
      // SQLite is canonical for the agentic path. The API reloads this record
      // below, immediately before invoking Claude, rather than trusting a
      // browser-supplied generation prompt as the source of business facts.
      await apiClient.saveBusinessContext(useBrandStore.getState().profile);
      // AgenticPreview watches the agent's staging directory directly while
      // it works (see the "sitebuilder:agentic-draft-update" dispatch below)
      // rather than waiting for the single "agentic-revision" event at the
      // end — that's the only thing that otherwise updates the preview, so
      // without this the panel sits static through the whole run. Dispatched
      // on the first SSE event rather than eagerly here: the API creates the
      // staging directory before it writes *any* event to the stream, so
      // waiting for one guarantees the directory exists once the draft
      // preview asks for it — firing this any earlier raced a real 404.
      let draftStarted = false;
      await apiClient.generate(resolvedChatId, input, session.agentic?.activeRevision, controller.signal, (event) => {
        if (!draftStarted) {
          draftStarted = true;
          useAgenticDraftStore.getState().startDraft(resolvedChatId);
        }
        const data = event.data as { text?: unknown; name?: unknown; input?: unknown };
        // The SDK's visible narration, status updates, and tool calls are
        // durable activity records. They stay separate from the final reply,
        // so generated-page copy never looks like it is still "thinking".
        if (event.type === "status" && typeof data.text === "string") {
          appendGenerationEvent(sessionId, assistantMessage.id, {
            type: "status",
            status: "complete",
            label: agenticActivityLabel(data.text),
          });
        }
        if (event.type === "reasoning" && typeof data.text === "string") {
          // Claude's visible narration is a response to the user, not an
          // implementation detail. Keep it as regular Markdown in the agent
          // message rather than rendering it as a BrainCircuit activity row.
          const current = useSessionsStore.getState().sessions[sessionId]?.messages
            .find((message) => message.id === assistantMessage.id)?.content;
          updateMessageContent(
            sessionId,
            assistantMessage.id,
            current && current !== INITIAL_STATUS ? `${current}\n\n${data.text}` : data.text,
          );
        }
        if (event.type === "tool" && typeof data.name === "string") {
          appendGenerationEvent(sessionId, assistantMessage.id, {
            type: "tool",
            status: "complete",
            label: `Used tool: ${data.name}`,
            detail: agenticActivityDetail(data.input),
          });
          // Read-only tools (Glob/Grep/Read) don't change staged output —
          // only reload the preview for the two that write files.
          if (data.name === "Write" || data.name === "Edit") {
            useAgenticDraftStore.getState().bumpDraft(resolvedChatId);
          }
        }
        if (event.type === "agentic-revision") {
          // Promotion has already atomically moved the working folder into
          // its versioned directory before the API sends this event. Apply
          // that complete revision immediately rather than waiting for a
          // second HTTP round trip and briefly dropping the live draft.
          const revision = agenticRevisionFromEvent(event.data);
          if (revision) {
            const existing = useSessionsStore.getState().sessions[sessionId]?.agentic;
            setAgenticArtifact(sessionId, withPromotedRevision(existing, revision), resolvedChatId);
            promotedRevision = revision.revision;
            manifestName = revision.manifest.name;
            // Not persisted server-side — capture it now, off the live
            // event, or it's gone once the stream ends.
            if (revision.changedElementIds) {
              useAgenticChangeHighlightStore.getState().setChanged(resolvedChatId, revision.revision, revision.changedElementIds);
            }
          }
        }
      });
      const remote = await apiClient.getChat(resolvedChatId);
      if (remote.agentic) {
        setAgenticArtifact(sessionId, remote.agentic, resolvedChatId);
        promotedRevision ??= remote.agentic.activeRevision;
        manifestName ??= remote.agentic.revisions.find((item) => item.revision === promotedRevision)?.manifest.name;
      }
      // The agent's own manifest name is the most reliable business name
      // available — more so than the brand-profile/prompt-derived guess used
      // to title the chat before generation even started (e.g. when the
      // onboarding business-name step was skipped). Only overwrite that
      // guess, never a title the guess itself didn't set.
      if (isInitialTitleTurn && manifestName) {
        const titleNow = useSessionsStore.getState().sessions[sessionId]?.title;
        if (titleNow === nextTitle && manifestName !== nextTitle) {
          renameSession(sessionId, manifestName);
          await apiClient.renameChat(resolvedChatId, manifestName);
        }
      }
      const current = useSessionsStore.getState().sessions[sessionId]?.messages
        .find((message) => message.id === assistantMessage.id)?.content;
      updateMessageContent(
        sessionId,
        assistantMessage.id,
        current && current !== INITIAL_STATUS
          ? `${current}\n\nYour agentic HTML site is ready to review.`
          : "Your agentic HTML site is ready to review.",
      );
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
      if (apiChatId) useAgenticDraftStore.getState().endDraft(apiChatId, promotedRevision);
      setIsRunning(false);
      abortRef.current = null;
      queueController.notifyIdle();
    }
  }, [addMessage, appendGenerationEvent, finishGeneration, queueController, renameSession, sessionId, setAgenticArtifact, setApiChatId, setMessageError, updateMessageContent]);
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
          onSectionChanged: (id) => useChangeHighlightStore.getState().markChanged(id),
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

  useEffect(() => {
    if (!sessionId) return;
    const input = useSessionsStore.getState().consumeInitialGeneration(sessionId);
    if (!input) return;
    void runTurn({
      role: "user",
      content: [{ type: "text", text: input }],
      parentId: null,
      sourceId: null,
      runConfig: undefined,
      createdAt: new Date(),
      metadata: { custom: {} },
    });
  }, [sessionId, runTurn]);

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
