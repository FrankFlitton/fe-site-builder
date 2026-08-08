import {
  ComposerPrimitive,
  AuiIf,
  QueueItemPrimitive,
  useAui,
  useAuiState,
  unstable_useComposerInput,
} from "@assistant-ui/react";
import { ArrowUpIcon, FastForwardIcon, MicIcon, SquareIcon, XIcon } from "lucide-react";
import { useEffect, type FC } from "react";
import { ComposerAddAttachment, ComposerAttachments } from "@/components/assistant-ui/attachment";
import { ModelSelector } from "@/components/assistant-ui/model-selector";
import { TooltipIconButton } from "@/components/assistant-ui/tooltip-icon-button";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useSelectionStore } from "@/store/selectionStore";
import { useSessionsStore } from "@/store/sessions";
import { useMarketingBriefStore } from "@/store/marketingBriefStore";
import { useModelStore } from "@/store/modelStore";
import { AGENT_MODEL_OPTIONS, MODEL_OPTIONS } from "@/llm/models";
import { sectionLabel } from "@/editor/selection";
import { CampaignBriefEditor, CampaignBriefInputSync } from "./marketingBrief";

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

export const Composer: FC = () => {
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
              "aui-composer-input caret-primary placeholder:text-muted-foreground/80 max-h-32 min-h-10 w-full resize-none bg-transparent px-2.5 py-1 text-sm leading-6 outline-none",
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
