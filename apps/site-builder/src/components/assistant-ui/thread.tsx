"use client";

import {
  ComposerAddAttachment,
  ComposerAttachments,
  UserMessageAttachments,
} from "@/components/assistant-ui/attachment";
import { ThreadFollowupSuggestions } from "@/components/assistant-ui/follow-up-suggestions";
import { MarkdownText } from "@/components/assistant-ui/markdown-text";
import {
  Reasoning,
  ReasoningContent,
  ReasoningRoot,
  ReasoningText,
  ReasoningTrigger,
} from "@/components/assistant-ui/reasoning";
import { ToolFallback } from "@/components/assistant-ui/tool-fallback";
import { GenerationActivity } from "@/components/assistant-ui/generation-activity";
import { ModelSelector } from "@/components/assistant-ui/model-selector";
import {
  ToolGroupContent,
  ToolGroupRoot,
  ToolGroupTrigger,
} from "@/components/assistant-ui/tool-group";
import { TooltipIconButton } from "@/components/assistant-ui/tooltip-icon-button";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useSelectionStore } from "@/store/selectionStore";
import { useSessionsStore } from "@/store/sessions";
import { useBrandStore } from "@/store/brandStore";
import { useMarketingBriefStore, type CampaignBrief, type CampaignType } from "@/store/marketingBriefStore";
import { useModelStore } from "@/store/modelStore";
import { AGENT_MODEL_OPTIONS, MODEL_OPTIONS } from "@/llm/models";
import { ONBOARDING_STEPS } from "@/chat/onboarding";
import { cleanupOnboardingAnswer } from "@/llm/client";
import { sectionLabel } from "@/editor/selection";
import {
  ActionBarMorePrimitive,
  ActionBarPrimitive,
  AuiIf,
  type AssistantState,
  BranchPickerPrimitive,
  ComposerPrimitive,
  ErrorPrimitive,
  groupPartByType,
  MessagePrimitive,
  QueueItemPrimitive,
  SuggestionPrimitive,
  ThreadPrimitive,
  type ToolCallMessagePartComponent,
  useAui,
  useAuiState,
  unstable_useComposerInput,
} from "@assistant-ui/react";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  BellIcon,
  BookOpenIcon,
  CalendarDaysIcon,
  CalendarIcon,
  CheckIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CopyIcon,
  DownloadIcon,
  FastForwardIcon,
  MicIcon,
  MegaphoneIcon,
  MoreHorizontalIcon,
  BadgePercentIcon,
  PencilIcon,
  RocketIcon,
  RefreshCwIcon,
  SquareIcon,
  TicketIcon,
  UsersIcon,
  XIcon,
} from "lucide-react";
import {
  createContext,
  useContext,
  type ComponentType,
  type FC,
  type FormEvent,
  type PropsWithChildren,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

export type ThreadGroupPart = MessagePrimitive.GroupedParts.GroupPart;

/**
 * Optional component overrides for the thread. `AssistantMessage` and
 * `Welcome` replace whole sections; the remaining slots override how the
 * assistant message renders tool calls and part groups. Tool UIs registered
 * by name (toolkit `render`, `useAssistantDataUI`) take precedence over
 * `ToolFallback`.
 */
export type ThreadComponents = {
  AssistantMessage?: ComponentType | undefined;
  Welcome?: ComponentType | undefined;
  ToolFallback?: ToolCallMessagePartComponent | undefined;
  ToolGroup?:
    | ComponentType<PropsWithChildren<{ group: ThreadGroupPart }>>
    | undefined;
  ReasoningGroup?:
    | ComponentType<PropsWithChildren<{ group: ThreadGroupPart }>>
    | undefined;
};

export type ThreadProps = {
  components?: ThreadComponents | undefined;
};

const EMPTY_COMPONENTS: ThreadComponents = {};

const ThreadComponentsContext =
  createContext<ThreadComponents>(EMPTY_COMPONENTS);

const STARTERS: { type: CampaignType; icon: ComponentType<{ className?: string }> }[] = [
  { type: "Promotion", icon: MegaphoneIcon },
  { type: "Seasonal campaign", icon: CalendarDaysIcon },
  { type: "Special offer", icon: BadgePercentIcon },
  { type: "Event", icon: CalendarIcon },
  { type: "Referral program", icon: UsersIcon },
  { type: "Brand story", icon: BookOpenIcon },
  { type: "Launch", icon: RocketIcon },
  { type: "Announcement", icon: BellIcon },
  { type: "Lead magnet", icon: TicketIcon },
];

function emptyBrief(type: CampaignType): CampaignBrief {
  return { type, goal: "", item: "", audience: "", timing: "" };
}

function campaignInstruction(brief: CampaignBrief | null): string {
  if (!brief) return "";
  const article = /^[aeiou]/i.test(brief.type) ? "an" : "a";
  const details = [
    brief.goal && `The goal is to ${brief.goal}.`,
    brief.item && `Feature ${brief.item}.`,
    brief.audience && `Speak to ${brief.audience}.`,
    brief.timing && `Timing or deadline: ${brief.timing}.`,
  ].filter(Boolean);
  return `Create ${article} ${brief.type.toLowerCase()} landing page for our business.${details.length ? ` ${details.join(" ")}` : ""} Use the shared business profile for the copy and visual direction.`;
}

// Startup exposes a loading placeholder thread; treat it as a new chat so
// the composer mounts centered. Loads after startup keep the docked layout.
const isNewChatView = (s: AssistantState) =>
  s.thread.messages.length === 0 &&
  (!s.thread.isLoading || s.threads.isLoading);

export const Thread: FC<ThreadProps> = ({ components = EMPTY_COMPONENTS }) => {
  const isEmpty = useAuiState(isNewChatView);

  return (
    <ThreadComponentsContext.Provider value={components}>
      <ThreadRoot isEmpty={isEmpty} />
    </ThreadComponentsContext.Provider>
  );
};

const ThreadRoot: FC<{ isEmpty: boolean }> = ({ isEmpty }) => {
  const { Welcome = ThreadWelcome } = useContext(ThreadComponentsContext);
  const onboardingComplete = useBrandStore((state) => state.onboarding.status === "complete");

  return (
    <ThreadPrimitive.Root
      className="aui-root aui-thread-root bg-background @container flex h-full flex-col"
      style={{
        ["--thread-max-width" as string]: "44rem",
        ["--composer-bg" as string]:
          "color-mix(in oklab, var(--color-muted) 30%, var(--color-background))",
        ["--composer-radius" as string]: "1.5rem",
        ["--composer-padding" as string]: "8px",
      }}
    >
      <ThreadPrimitive.Viewport
        turnAnchor="top"
        data-slot="aui_thread-viewport"
        className="relative flex min-h-0 flex-1 flex-col overflow-x-auto overflow-y-scroll scroll-smooth"
      >
        <div
          className={cn(
            "mx-auto flex w-full max-w-(--thread-max-width) flex-1 flex-col px-4 pt-4",
            isEmpty && "justify-center",
          )}
        >
          <AuiIf condition={isNewChatView}>
            <Welcome />
          </AuiIf>

          <div
            data-slot="aui_message-group"
            className="mb-14 flex flex-col gap-y-6 empty:hidden"
          >
            <ThreadPrimitive.Messages>
              {() => <ThreadMessage />}
            </ThreadPrimitive.Messages>
          </div>

          <ThreadPrimitive.ViewportFooter
            className={cn(
              "aui-thread-viewport-footer bg-background flex shrink-0 flex-col gap-4 overflow-visible pb-4 md:pb-6",
              !isEmpty &&
                "sticky bottom-0 mt-auto rounded-t-(--composer-radius)",
            )}
          >
            <ThreadScrollToBottom />
            <ThreadFollowupSuggestions />
            <Composer />
            {onboardingComplete && (
              <AuiIf condition={(s) => isNewChatView(s) && s.composer.isEmpty}>
                <ThreadSuggestions />
              </AuiIf>
            )}
          </ThreadPrimitive.ViewportFooter>
        </div>
      </ThreadPrimitive.Viewport>
    </ThreadPrimitive.Root>
  );
};

const ThreadMessage: FC = () => {
  const { AssistantMessage: AssistantMessageComponent = AssistantMessage } =
    useContext(ThreadComponentsContext);
  const role = useAuiState((s) => s.message.role);
  const isEditing = useAuiState((s) => s.message.composer.isEditing);

  if (isEditing) return <EditComposer />;
  if (role === "user") return <UserMessage />;
  return <AssistantMessageComponent />;
};

const ThreadScrollToBottom: FC = () => {
  return (
    <ThreadPrimitive.ScrollToBottom asChild>
      <TooltipIconButton
        tooltip="Scroll to bottom"
        variant="outline"
        className="aui-thread-scroll-to-bottom dark:border-border dark:bg-background dark:hover:bg-accent absolute -top-12 z-10 self-center rounded-full p-4 disabled:invisible"
      >
        <ArrowDownIcon />
      </TooltipIconButton>
    </ThreadPrimitive.ScrollToBottom>
  );
};

const ThreadWelcome: FC = () => {
  const onboarding = useBrandStore((state) => state.onboarding);
  const step = ONBOARDING_STEPS[onboarding.currentStep];

  if (onboarding.status !== "complete" && step) {
    return <OnboardingForm />;
  }

  return <MarketingStarters />;
};

type BrowserRecognition = {
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

const OnboardingForm: FC = () => {
  const profile = useBrandStore((state) => state.profile);
  const onboarding = useBrandStore((state) => state.onboarding);
  const saveOnboardingField = useBrandStore((state) => state.saveOnboardingField);
  const advanceOnboarding = useBrandStore((state) => state.advanceOnboarding);
  const skipOnboardingStep = useBrandStore((state) => state.skipOnboardingStep);
  const finishOnboarding = useBrandStore((state) => state.finishOnboarding);
  const modelId = useModelStore((state) => state.selectedModelId);
  const step = ONBOARDING_STEPS[onboarding.currentStep]!;
  const hasSuggestion = onboarding.suggestions?.[step.field] !== undefined && profile[step.field] === undefined;
  const [answer, setAnswer] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [isDictating, setIsDictating] = useState(false);
  const [voiceNotice, setVoiceNotice] = useState<string>();
  const recognition = useRef<BrowserRecognition | null>(null);

  useEffect(() => {
    const suggestion = onboarding.suggestions?.[step.field] ?? profile[step.field];
    setAnswer(Array.isArray(suggestion) ? suggestion.join(", ") : suggestion ?? "");
    setVoiceNotice(undefined);
  }, [step.field, onboarding.suggestions, profile]);

  useEffect(() => () => recognition.current?.stop(), []);

  const startDictation = () => {
    const supported = window as unknown as {
      SpeechRecognition?: new () => BrowserRecognition;
      webkitSpeechRecognition?: new () => BrowserRecognition;
    };
    const Recognition = supported.SpeechRecognition ?? supported.webkitSpeechRecognition;
    if (!Recognition) {
      setVoiceNotice("Voice input is not supported by this browser.");
      return;
    }
    const next = new Recognition();
    recognition.current = next;
    next.continuous = false;
    next.interimResults = false;
    next.onresult = (event) => {
      const transcript = Array.from(event.results).map((result) => result[0]?.transcript ?? "").join(" ").trim();
      if (transcript) setAnswer((current) => [current, transcript].filter(Boolean).join(" "));
    };
    next.onend = () => setIsDictating(false);
    setIsDictating(true);
    next.start();
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!answer.trim() || isSaving) return;
    setIsSaving(true);
    try {
      const result = await cleanupOnboardingAnswer(modelId, step.field, answer, profile);
      saveOnboardingField(step.field, result.value, undefined, result.suggestions);
    } catch {
      saveOnboardingField(
        step.field,
        step.field === "industryVerticals" || step.field === "styleSignals" ? [answer] : answer,
        "We saved your original answer because it could not be cleaned right now.",
      );
    } finally {
      advanceOnboarding(ONBOARDING_STEPS.length);
      setIsSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className="aui-thread-welcome-root mb-6 flex w-full flex-col gap-4 px-4">
      <div className="flex flex-col gap-1 text-center">
        <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Optional setup · {onboarding.currentStep + 1} of {ONBOARDING_STEPS.length}</p>
        <h1 className="text-2xl font-semibold">Let’s make this feel like your business.</h1>
        <p className="text-sm text-muted-foreground">{step.question}</p>
      </div>
      <label className="rounded-xl border border-border bg-muted/30 p-3 text-sm">
        <span className="font-medium">{step.label}</span>
        <textarea value={answer} onChange={(event) => setAnswer(event.target.value)} disabled={isSaving} rows={3} placeholder={step.placeholder} className="mt-2 w-full resize-none rounded-md border border-border bg-background px-3 py-2 text-foreground outline-none focus:border-ring" />
      </label>
      {hasSuggestion && <p className="rounded-md bg-muted px-3 py-2 text-center text-sm text-muted-foreground">We prefilled a suggestion from your earlier answers. Edit it or save it as-is.</p>}
      {onboarding.lastSavedField && <p role="status" className="rounded-md bg-primary/10 px-3 py-2 text-center text-sm text-primary">Saved {ONBOARDING_STEPS.find((item) => item.field === onboarding.lastSavedField)?.label ?? "your answer"}. Review the next suggestion or edit it first.</p>}
      {onboarding.cleanupNotice && <p role="status" className="rounded-md bg-muted px-3 py-2 text-center text-sm text-muted-foreground">{onboarding.cleanupNotice}</p>}
      {voiceNotice && <p role="status" className="text-center text-xs text-muted-foreground">{voiceNotice}</p>}
      <div className="flex flex-wrap justify-center gap-2">
        <Button type="button" variant="outline" size="sm" disabled={isSaving} onClick={isDictating ? () => recognition.current?.stop() : startDictation}>
          <MicIcon className="size-3.5" /> {isDictating ? "Stop voice input" : "Use voice input"}
        </Button>
        <Button type="button" variant="outline" size="sm" disabled={isSaving} onClick={() => skipOnboardingStep(ONBOARDING_STEPS.length)}>Skip</Button>
        <Button type="button" variant="ghost" size="sm" disabled={isSaving} onClick={finishOnboarding}>Finish setup</Button>
        <Button type="submit" size="sm" disabled={isSaving || !answer.trim()}>{isSaving ? "Saving…" : "Save and continue"}</Button>
      </div>
    </form>
  );
};

const MarketingStarters: FC = () => {
  const setBrief = useMarketingBriefStore((state) => state.setBrief);
  const onboarding = useBrandStore((state) => state.onboarding);
  return (
    <div className="aui-thread-welcome-root mb-6 flex flex-col items-center gap-4 px-4 text-center">
      <div>
        <h1 className="aui-thread-welcome-message-inner text-2xl font-semibold">What are you promoting?</h1>
        <p className="mt-1 text-sm text-muted-foreground">Start with a campaign brief, or describe any landing page below.</p>
      </div>
      {onboarding.lastSavedField && (
        <p role="status" className="rounded-md bg-primary/10 px-3 py-2 text-sm text-primary">Setup saved. You can edit these details anytime in Brand identity.</p>
      )}
      <div className="grid w-full grid-cols-3 gap-2">
        {STARTERS.map(({ type, icon: Icon }) => (
          <button
            key={type}
            type="button"
            onClick={() => setBrief(emptyBrief(type))}
            className="flex min-h-22 flex-col items-center justify-center gap-1.5 rounded-lg border border-border px-2 py-2 text-xs font-medium transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"
            aria-label={`Start a ${type} campaign brief`}
          >
            <Icon className="size-4 text-primary" />
            <span>{type}</span>
          </button>
        ))}
      </div>
    </div>
  );
};

const ThreadSuggestions: FC = () => {
  return (
    <div className="aui-thread-welcome-suggestions flex w-full flex-wrap items-center justify-center gap-2 px-4">
      <ThreadPrimitive.Suggestions>
        {() => <ThreadSuggestionItem />}
      </ThreadPrimitive.Suggestions>
    </div>
  );
};

const ThreadSuggestionItem: FC = () => {
  return (
    <div className="aui-thread-welcome-suggestion-display fade-in slide-in-from-bottom-2 animate-in fill-mode-both duration-200">
      <SuggestionPrimitive.Trigger send asChild>
        <Button
          variant="ghost"
          className="aui-thread-welcome-suggestion text-foreground hover:bg-muted border-border/60 h-auto gap-1.5 rounded-full border px-3.5 py-1.5 text-sm font-normal whitespace-nowrap transition-colors"
        >
          <SuggestionPrimitive.Title className="aui-thread-welcome-suggestion-text-1" />
          <SuggestionPrimitive.Description className="aui-thread-welcome-suggestion-text-2 empty:hidden" />
        </Button>
      </SuggestionPrimitive.Trigger>
    </div>
  );
};

const Composer: FC = () => {
  const targetId = useSelectionStore((state) => state.pendingAssistantTargetId);
  const activeSession = useSessionsStore((state) =>
    state.activeSessionId ? state.sessions[state.activeSessionId] : undefined,
  );
  const target = activeSession?.site.pages[0]?.sections.find((section) => section.id === targetId);
  const brief = useMarketingBriefStore((state) => state.brief);
  const setBrief = useMarketingBriefStore((state) => state.setBrief);
  const setGenerationMode = useSessionsStore((state) => state.setGenerationMode);
  const generationMode = activeSession?.generationMode ?? "structured";
  const selectedModelId = useModelStore((state) => state.selectedModelId);
  const setSelectedModelId = useModelStore((state) => state.setSelectedModelId);
  const modelId = generationMode === "agentic" ? AGENT_MODEL_OPTIONS[0]!.id : selectedModelId;
  const handleModelChange = (id: string) => {
    if (!activeSession) return;
    const isAgentOption = AGENT_MODEL_OPTIONS.some((option) => option.id === id);
    setGenerationMode(activeSession.id, isAgentOption ? "agentic" : "structured");
    if (!isAgentOption) setSelectedModelId(id);
  };
  const aui = useAui();

  return (
    <ComposerPrimitive.Root
      className="aui-composer-root relative flex w-full flex-col"
      onSubmit={(event) => {
        // The primitive's default submit steers (aborts + interrupts) while a
        // run is in flight, since `composer.send()` with no options resolves
        // `steer` from `isRunning`. Enter/plain-submit should queue instead —
        // only the explicit "stop and send" action (ComposerAction below)
        // should steer.
        event.preventDefault();
        aui.composer.send({ steer: false });
      }}
    >
      <CampaignBriefEditor brief={brief} setBrief={setBrief} />
      <CampaignBriefInputSync brief={brief} />
      <ComposerSelectionFocus targetLabel={target ? sectionLabel(target) : undefined} />
      <AgenticReferenceFocus />
      <ComposerPrimitive.AttachmentDropzone asChild>
        <div
          data-slot="aui_composer-shell"
          className="border-border/60 data-[dragging=true]:border-ring focus-within:border-border dark:border-muted-foreground/15 dark:focus-within:border-muted-foreground/30 flex w-full flex-col gap-2 rounded-(--composer-radius) border bg-(--composer-bg) p-(--composer-padding) shadow-[0_4px_16px_-8px_rgba(0,0,0,0.08),0_1px_2px_rgba(0,0,0,0.04)] transition-[border-color,box-shadow] focus-within:shadow-[0_6px_24px_-8px_rgba(0,0,0,0.12),0_1px_2px_rgba(0,0,0,0.05)] data-[dragging=true]:border-dashed data-[dragging=true]:bg-[color-mix(in_oklab,var(--color-accent)_50%,var(--color-background))] dark:shadow-none"
        >
          {target && (
            <div className="flex items-center gap-1 self-start rounded-full bg-primary/10 px-2 py-1 text-xs font-medium text-primary">
              Editing: {sectionLabel(target)}
            </div>
          )}
          <ComposerAttachments />
          <ComposerQueueList />
          <ComposerPrimitive.Input
            placeholder="Send a message..."
            className={cn(
              "aui-composer-input caret-primary placeholder:text-muted-foreground/80 max-h-32 min-h-10 w-full resize-none bg-transparent px-2.5 py-1 text-base outline-none",
              brief && "sr-only",
            )}
            rows={1}
            autoFocus={!brief}
            enterKeyHint="send"
            aria-label="Message input"
          />
          <ComposerAction
            briefActive={Boolean(brief)}
            modelId={modelId}
            onModelChange={handleModelChange}
          />
        </div>
      </ComposerPrimitive.AttachmentDropzone>
    </ComposerPrimitive.Root>
  );
};

/**
 * Up to ~5 rows visible at once, scrolling for more — queued messages waiting
 * to run after the current generation finishes.
 */
const ComposerQueueList: FC = () => {
  const queueLength = useAuiState((s) => s.composer.queue.length);
  if (queueLength === 0) return null;

  return (
    <div
      data-slot="aui_composer-queue"
      className="flex max-h-[180px] flex-col gap-0.5 overflow-y-auto rounded-lg border border-border/60 bg-muted/30 p-1"
      aria-label="Queued messages"
    >
      <ComposerPrimitive.Queue>
        {({ queueItem }) => (
          <div className="group/queue-item flex items-center gap-1.5 rounded-md px-2 py-1 text-xs text-muted-foreground">
            <FastForwardIcon className="size-3 shrink-0 opacity-60" aria-hidden />
            <QueueItemPrimitive.Text className="min-w-0 flex-1 truncate" />
            <QueueItemPrimitive.Remove asChild>
              <TooltipIconButton
                tooltip="Remove from queue"
                type="button"
                variant="ghost"
                size="icon"
                className="size-5 shrink-0 rounded-full opacity-0 group-hover/queue-item:opacity-100"
                aria-label={`Remove queued message: ${queueItem.parts.find((part) => part.type === "text")?.text ?? ""}`}
              >
                <XIcon className="size-3" />
              </TooltipIconButton>
            </QueueItemPrimitive.Remove>
          </div>
        )}
      </ComposerPrimitive.Queue>
    </div>
  );
};

const CampaignBriefInputSync: FC<{ brief: CampaignBrief | null }> = ({ brief }) => {
  const { setText } = unstable_useComposerInput();
  const instruction = useMemo(() => campaignInstruction(brief), [brief]);
  const previousBrief = useRef(brief);

  useEffect(() => {
    if (brief) setText(instruction);
    else if (previousBrief.current) setText("");
    previousBrief.current = brief;
  }, [brief, instruction, setText]);
  return null;
};

const CampaignBriefEditor: FC<{
  brief: CampaignBrief | null;
  setBrief: (brief: CampaignBrief | null) => void;
}> = ({ brief, setBrief }) => {
  if (!brief) return null;
  const update = <K extends keyof CampaignBrief>(key: K, value: CampaignBrief[K]) => {
    setBrief({ ...brief, [key]: value });
  };
  return (
    <fieldset className="mb-2 grid grid-cols-2 gap-2 rounded-xl border border-border bg-background/70 p-2 text-left">
      <legend className="sr-only">Campaign brief</legend>
      <label className="col-span-2 text-xs font-medium text-muted-foreground">Campaign brief</label>
      <label className="text-xs text-muted-foreground">
        Campaign type
        <select aria-label="Campaign type" value={brief.type} onChange={(e) => e.target.value ? update("type", e.target.value as CampaignType) : setBrief(null)} className="mt-1 w-full rounded border border-border bg-background px-2 py-1 text-sm text-foreground">
          <option value="">Clear campaign</option>
          {STARTERS.map(({ type }) => <option key={type} value={type}>{type}</option>)}
        </select>
      </label>
      <label className="text-xs text-muted-foreground">
        Goal
        <input aria-label="Campaign goal" value={brief.goal} onChange={(e) => update("goal", e.target.value)} className="mt-1 w-full rounded border border-border bg-background px-2 py-1 text-sm text-foreground" placeholder="e.g. drive bookings" />
      </label>
      <label className="text-xs text-muted-foreground">
        Offer, event, or item
        <input aria-label="Campaign item" value={brief.item} onChange={(e) => update("item", e.target.value)} className="mt-1 w-full rounded border border-border bg-background px-2 py-1 text-sm text-foreground" placeholder="Optional" />
      </label>
      <label className="text-xs text-muted-foreground">
        Audience
        <input aria-label="Campaign audience" value={brief.audience} onChange={(e) => update("audience", e.target.value)} className="mt-1 w-full rounded border border-border bg-background px-2 py-1 text-sm text-foreground" placeholder="Optional" />
      </label>
      <label className="text-xs text-muted-foreground">
        Timing or deadline
        <input aria-label="Campaign timing" value={brief.timing} onChange={(e) => update("timing", e.target.value)} className="mt-1 w-full rounded border border-border bg-background px-2 py-1 text-sm text-foreground" placeholder="Optional" />
      </label>
      <div className="flex items-end justify-end">
        <Button type="button" variant="ghost" size="sm" onClick={() => setBrief(null)}>Clear brief</Button>
      </div>
    </fieldset>
  );
};

/** Focuses the existing assistant-ui composer after the preview overlay hands off. */
const ComposerSelectionFocus: FC<{ targetLabel?: string }> = ({ targetLabel }) => {
  const { setText, value } = unstable_useComposerInput();

  useEffect(() => {
    if (!targetLabel) return;
    if (!value) setText("");
    requestAnimationFrame(() => {
      document.querySelector<HTMLTextAreaElement>(".aui-composer-input")?.focus();
    });
  }, [targetLabel, setText, value]);

  return null;
};

/** Receives an editor handoff without coupling the cross-origin iframe to assistant-ui. */
const AgenticReferenceFocus: FC = () => {
  const { setText, value } = unstable_useComposerInput();

  useEffect(() => {
    const referenceSelection = (event: Event) => {
      const detail = (event as CustomEvent<unknown>).detail;
      if (typeof detail !== "object" || detail === null) return;
      const reference = detail as { pageId?: unknown; pageTitle?: unknown; elements?: unknown };
      if (typeof reference.pageId !== "string" || typeof reference.pageTitle !== "string"
        || !Array.isArray(reference.elements) || !reference.elements.every((element) => typeof element === "object" && element !== null
          && typeof (element as { id?: unknown }).id === "string" && typeof (element as { label?: unknown }).label === "string"
          && typeof (element as { tagName?: unknown }).tagName === "string")) return;
      // assistant-ui Directive Text syntax keeps the compact, friendly label
      // visible to a person while preserving the stable builder id the agent
      // must use to address the actual HTML node.
      const directives = reference.elements.map((element) => {
        const { id, label, tagName } = element as { id: string; label: string; tagName: string };
        const safeId = id.replace(/[^A-Za-z0-9_-]/g, "");
        const safeLabel = `${tagName} · ${label}`.replace(/[\[\]{}\r\n]/g, " ").trim().slice(0, 72);
        return safeId ? `:node[${safeLabel}]{id=${safeId}}` : "";
      }).filter(Boolean).join(" ");
      if (!directives) return;
      setText(value ? `${value}\n\n${directives} ` : `${directives} `);
      requestAnimationFrame(() => document.querySelector<HTMLTextAreaElement>(".aui-composer-input")?.focus());
    };
    document.addEventListener("sitebuilder:agentic-reference", referenceSelection);
    return () => document.removeEventListener("sitebuilder:agentic-reference", referenceSelection);
  }, [setText, value]);

  return null;
};

const ComposerAction: FC<{
  briefActive?: boolean;
  modelId: string;
  onModelChange: (id: string) => void;
}> = ({ briefActive = false, modelId, onModelChange }) => {
  const aui = useAui();
  const canSend = useAuiState((s) => s.composer.canSend);
  const isRunning = useAuiState((s) => s.thread.isRunning);

  return (
    <div className="aui-composer-action-wrapper relative flex items-center justify-between">
      <div className="flex items-center gap-1.5">
        {!briefActive && <ComposerAddAttachment />}
        <ModelSelector
          value={modelId}
          onValueChange={onModelChange}
          groups={[
            { heading: "Structured", options: MODEL_OPTIONS },
            { heading: "HTML Agent", options: AGENT_MODEL_OPTIONS },
          ]}
        />
      </div>
      <div className="flex items-center gap-1.5">
        {!briefActive && <AuiIf condition={(s) => s.thread.capabilities.dictation}>
          <AuiIf condition={(s) => s.composer.dictation == null}>
            <ComposerPrimitive.Dictate asChild>
              <TooltipIconButton
                tooltip="Voice input"
                side="bottom"
                type="button"
                variant="ghost"
                size="icon"
                className="aui-composer-dictate size-7 rounded-full"
                aria-label="Start voice input"
              >
                <MicIcon className="aui-composer-dictate-icon size-4" />
              </TooltipIconButton>
            </ComposerPrimitive.Dictate>
          </AuiIf>
          <AuiIf condition={(s) => s.composer.dictation != null}>
            <ComposerPrimitive.StopDictation asChild>
              <TooltipIconButton
                tooltip="Stop dictation"
                side="bottom"
                type="button"
                variant="ghost"
                size="icon"
                className="aui-composer-stop-dictation text-destructive size-7 rounded-full"
                aria-label="Stop voice input"
              >
                <SquareIcon className="aui-composer-stop-dictation-icon size-3.5 animate-pulse fill-current" />
              </TooltipIconButton>
            </ComposerPrimitive.StopDictation>
          </AuiIf>
        </AuiIf>}
        <AuiIf condition={(s) => s.thread.isRunning}>
          <ComposerPrimitive.Cancel asChild>
            <Button
              type="button"
              variant="default"
              size="icon"
              className="aui-composer-cancel size-7 rounded-full"
              aria-label="Stop generating"
            >
              <SquareIcon className="aui-composer-cancel-icon size-3.5 fill-current" />
            </Button>
          </ComposerPrimitive.Cancel>
        </AuiIf>
        {isRunning && canSend && (
          <TooltipIconButton
            tooltip="Stop and send now"
            side="bottom"
            type="button"
            variant="default"
            size="icon"
            onClick={() => aui.composer.send({ steer: true })}
            className="aui-composer-steer size-7 rounded-full"
            aria-label="Stop generating and send this message now"
          >
            <FastForwardIcon className="aui-composer-steer-icon size-4" />
          </TooltipIconButton>
        )}
        {/* Once a queue adapter is wired in, a bare send() steers (aborts +
            interrupts) by default while running. This button explicitly
            passes steer:false so it queues behind the current run instead —
            "Stop and send now" above is the only steering action. */}
        <TooltipIconButton
          tooltip={isRunning ? "Add to queue" : "Send message"}
          side="bottom"
          type="button"
          variant="default"
          size="icon"
          disabled={!canSend}
          onClick={() => aui.composer.send({ steer: false })}
          className="aui-composer-send size-7 rounded-full"
          aria-label={isRunning ? "Add message to queue" : "Send message"}
        >
          <ArrowUpIcon className="aui-composer-send-icon size-4.5" />
        </TooltipIconButton>
      </div>
    </div>
  );
};

const MessageError: FC = () => {
  return (
    <MessagePrimitive.Error>
      <ErrorPrimitive.Root className="aui-message-error-root border-destructive bg-destructive/10 text-destructive dark:bg-destructive/5 mt-2 rounded-md border p-3 text-sm dark:text-red-200">
        <ErrorPrimitive.Message className="aui-message-error-message line-clamp-2" />
      </ErrorPrimitive.Root>
    </MessagePrimitive.Error>
  );
};

const AssistantMessage: FC = () => {
  const {
    ToolFallback: ToolFallbackComponent = ToolFallback,
    ToolGroup,
    ReasoningGroup,
  } = useContext(ThreadComponentsContext);
  const messageId = useAuiState((state) => state.message.id);
  const generationEvents = useSessionsStore(
    (state) => state.activeSessionId
      ? state.sessions[state.activeSessionId]?.messages.find((message) => message.id === messageId)?.generationEvents
      : undefined,
  );
  const messageContent = useSessionsStore(
    (state) => state.activeSessionId
      ? state.sessions[state.activeSessionId]?.messages.find((message) => message.id === messageId)?.content
      : undefined,
  );
  // The activity row is the loading UI. Never show the storage placeholder as
  // a regular assistant response (or alongside assistant-ui's text cursor),
  // otherwise an in-progress HTML-agent turn reads as a frozen "Thinking…"
  // message beneath the actual status.
  const isLoadingPlaceholder = messageContent === "Thinking…"
    && generationEvents?.some((event) => event.status === "running");

  const ACTION_BAR_PT = "pt-1.5";
  // Keep the action bar inside the contained root's paint box, then cancel its reserved space in flow.
  const ACTION_BAR_HEIGHT = `min-h-7.5 ${ACTION_BAR_PT}`;

  return (
    <MessagePrimitive.Root
      data-slot="aui_assistant-message-root"
      data-role="assistant"
      className="fade-in slide-in-from-bottom-1 animate-in relative -mb-7.5 pb-7.5 duration-150 [contain-intrinsic-size:auto_200px] [content-visibility:auto]"
    >
      <div
        data-slot="aui_assistant-message-content"
        className="text-foreground px-2 leading-relaxed wrap-break-word"
      >
        <GenerationActivity events={generationEvents} />
        <MessagePrimitive.GroupedParts
          groupBy={groupPartByType({
            reasoning: ["group-chainOfThought", "group-reasoning"],
            "tool-call": ["group-chainOfThought", "group-tool"],
            "standalone-tool-call": [],
          })}
        >
          {({ part, children }) => {
            switch (part.type) {
              case "group-chainOfThought":
                return <div data-slot="aui_chain-of-thought">{children}</div>;
              case "group-tool":
                if (ToolGroup) {
                  return <ToolGroup group={part}>{children}</ToolGroup>;
                }
                return (
                  <ToolGroupRoot variant="ghost">
                    <ToolGroupTrigger
                      count={part.indices.length}
                      active={part.status.type === "running"}
                    />
                    <ToolGroupContent>{children}</ToolGroupContent>
                  </ToolGroupRoot>
                );
              case "group-reasoning": {
                if (ReasoningGroup) {
                  return (
                    <ReasoningGroup group={part}>{children}</ReasoningGroup>
                  );
                }
                const running = part.status.type === "running";
                return (
                  <ReasoningRoot streaming={running}>
                    <ReasoningTrigger active={running} />
                    <ReasoningContent aria-busy={running}>
                      <ReasoningText>{children}</ReasoningText>
                    </ReasoningContent>
                  </ReasoningRoot>
                );
              }
              case "text":
                return isLoadingPlaceholder ? null : <MarkdownText />;
              case "reasoning":
                return <Reasoning {...part} />;
              case "tool-call":
                return part.toolUI ?? <ToolFallbackComponent {...part} />;
              case "data":
                return part.dataRendererUI;
              case "indicator":
                if (isLoadingPlaceholder) return null;
                return (
                  <span
                    data-slot="aui_assistant-message-indicator"
                    className="animate-pulse font-sans"
                    aria-label="Assistant is working"
                  >
                    {"●"}
                  </span>
                );
              default:
                return null;
            }
          }}
        </MessagePrimitive.GroupedParts>
        <MessageError />
      </div>

      <div
        data-slot="aui_assistant-message-footer"
        className={cn("ms-2 flex items-center", ACTION_BAR_HEIGHT)}
      >
        <BranchPicker />
        <AssistantActionBar />
      </div>
    </MessagePrimitive.Root>
  );
};

const AssistantActionBar: FC = () => {
  return (
    <ActionBarPrimitive.Root
      hideWhenRunning
      autohide="not-last"
      className="aui-assistant-action-bar-root text-muted-foreground animate-in fade-in col-start-3 row-start-2 -ms-1 flex gap-1 duration-200"
    >
      <ActionBarPrimitive.Copy asChild>
        <TooltipIconButton tooltip="Copy">
          <AuiIf condition={(s) => s.message.isCopied}>
            <CheckIcon className="animate-in zoom-in-50 fade-in duration-200 ease-out" />
          </AuiIf>
          <AuiIf condition={(s) => !s.message.isCopied}>
            <CopyIcon className="animate-in zoom-in-75 fade-in duration-150" />
          </AuiIf>
        </TooltipIconButton>
      </ActionBarPrimitive.Copy>
      <ActionBarPrimitive.Reload asChild>
        <TooltipIconButton tooltip="Retry">
          <RefreshCwIcon />
        </TooltipIconButton>
      </ActionBarPrimitive.Reload>
      <ActionBarMorePrimitive.Root>
        <ActionBarMorePrimitive.Trigger asChild>
          <TooltipIconButton
            tooltip="More"
            className="data-[state=open]:bg-accent"
          >
            <MoreHorizontalIcon />
          </TooltipIconButton>
        </ActionBarMorePrimitive.Trigger>
        <ActionBarMorePrimitive.Content
          side="bottom"
          align="start"
          sideOffset={6}
          className="aui-action-bar-more-content bg-popover/95 text-popover-foreground data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 data-[state=open]:animate-in data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 data-[state=closed]:animate-out data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 z-50 min-w-[8rem] overflow-hidden rounded-xl border p-1.5 shadow-lg backdrop-blur-sm"
        >
          <ActionBarPrimitive.ExportMarkdown asChild>
            <ActionBarMorePrimitive.Item className="aui-action-bar-more-item hover:bg-accent hover:text-accent-foreground focus:bg-accent focus:text-accent-foreground flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-sm outline-none select-none">
              <DownloadIcon className="size-4" />
              Export as Markdown
            </ActionBarMorePrimitive.Item>
          </ActionBarPrimitive.ExportMarkdown>
        </ActionBarMorePrimitive.Content>
      </ActionBarMorePrimitive.Root>
    </ActionBarPrimitive.Root>
  );
};

const UserMessage: FC = () => {
  return (
    <MessagePrimitive.Root
      data-slot="aui_user-message-root"
      className="fade-in slide-in-from-bottom-1 animate-in grid auto-rows-auto grid-cols-[minmax(72px,1fr)_auto] content-start gap-y-2 px-2 duration-150 [contain-intrinsic-size:auto_200px] [content-visibility:auto] [&:where(>*)]:col-start-2"
      data-role="user"
    >
      <UserMessageAttachments />

      <div className="aui-user-message-content-wrapper relative col-start-2 min-w-0">
        <div className="aui-user-message-content peer bg-muted text-foreground rounded-xl px-4 py-2 wrap-break-word empty:hidden">
          <MessagePrimitive.Parts />
        </div>
        <div className="aui-user-action-bar-wrapper absolute start-0 top-1/2 -translate-x-full -translate-y-1/2 pe-2 peer-empty:hidden rtl:translate-x-full">
          <UserActionBar />
        </div>
      </div>

      <BranchPicker
        data-slot="aui_user-branch-picker"
        className="col-span-full col-start-1 row-start-3 -me-1 justify-end"
      />
    </MessagePrimitive.Root>
  );
};

const UserActionBar: FC = () => {
  return (
    <ActionBarPrimitive.Root
      hideWhenRunning
      // A user turn is normally followed by an assistant turn, so "not-last"
      // would unmount its only action and make editing impossible.
      autohide="never"
      className="aui-user-action-bar-root flex flex-col items-end"
    >
      <ActionBarPrimitive.Edit asChild>
        <TooltipIconButton tooltip="Edit" className="aui-user-action-edit">
          <PencilIcon />
        </TooltipIconButton>
      </ActionBarPrimitive.Edit>
    </ActionBarPrimitive.Root>
  );
};

const EditComposer: FC = () => {
  return (
    <MessagePrimitive.Root
      data-slot="aui_edit-composer-wrapper"
      className="flex flex-col px-2 [contain-intrinsic-size:auto_200px] [content-visibility:auto]"
    >
      <ComposerPrimitive.Root className="aui-edit-composer-root border-border/60 dark:border-muted-foreground/15 ms-auto flex w-full max-w-[85%] flex-col rounded-(--composer-radius) border bg-(--composer-bg) shadow-[0_4px_16px_-8px_rgba(0,0,0,0.08),0_1px_2px_rgba(0,0,0,0.04)] dark:shadow-none">
        <ComposerPrimitive.Input
          className="aui-edit-composer-input text-foreground min-h-14 w-full resize-none bg-transparent px-4 pt-3 pb-1 text-base outline-none"
          autoFocus
        />
        <div className="aui-edit-composer-footer mx-2.5 mb-2.5 flex items-center gap-1.5 self-end">
          <ComposerPrimitive.Cancel asChild>
            <Button
              variant="ghost"
              size="sm"
              className="h-8 rounded-full px-3.5"
            >
              Cancel
            </Button>
          </ComposerPrimitive.Cancel>
          <ComposerPrimitive.Send asChild>
            <Button size="sm" className="h-8 rounded-full px-3.5">
              Update
            </Button>
          </ComposerPrimitive.Send>
        </div>
      </ComposerPrimitive.Root>
    </MessagePrimitive.Root>
  );
};

const BranchPicker: FC<BranchPickerPrimitive.Root.Props> = ({
  className,
  ...rest
}) => {
  return (
    <BranchPickerPrimitive.Root
      hideWhenSingleBranch
      className={cn(
        "aui-branch-picker-root text-muted-foreground -ms-2 me-2 inline-flex items-center text-xs",
        className,
      )}
      {...rest}
    >
      <BranchPickerPrimitive.Previous asChild>
        <TooltipIconButton tooltip="Previous">
          <ChevronLeftIcon />
        </TooltipIconButton>
      </BranchPickerPrimitive.Previous>
      <span className="aui-branch-picker-state font-medium">
        <BranchPickerPrimitive.Number /> / <BranchPickerPrimitive.Count />
      </span>
      <BranchPickerPrimitive.Next asChild>
        <TooltipIconButton tooltip="Next">
          <ChevronRightIcon />
        </TooltipIconButton>
      </BranchPickerPrimitive.Next>
    </BranchPickerPrimitive.Root>
  );
};
