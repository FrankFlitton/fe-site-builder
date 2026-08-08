"use client";

import {
  CheckIcon,
  ChevronDownIcon,
  PaletteIcon,
  PanelsTopLeftIcon,
  TagIcon,
  TerminalIcon,
  WrenchIcon,
} from "lucide-react";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { DotMatrix, type DotMatrixState } from "@/components/assistant-ui/dot-matrix";
import type { GenerationEvent } from "@/chat/generationEvents";

function matrixState(event: GenerationEvent): DotMatrixState {
  if (event.status === "error") return "error";
  if (event.status === "complete") return "success";
  if (event.type === "section") return "streaming";
  if (event.type === "theme" || event.type === "brand") return "syncing";
  return "thinking";
}

function EventIcon({ type }: Pick<GenerationEvent, "type">) {
  const testId = `generation-activity-icon-${type}`;
  if (type === "section") return <PanelsTopLeftIcon className="size-3.5" data-testid={testId} />;
  if (type === "theme") return <PaletteIcon className="size-3.5" data-testid={testId} />;
  if (type === "brand") return <TagIcon className="size-3.5" data-testid={testId} />;
  if (type === "tool") return <WrenchIcon className="size-3.5" data-testid={testId} />;
  // Agent lifecycle/orchestration steps (e.g. "Claude is planning the
  // site") — a distinct glyph from the wrench used for an actual tool
  // invocation, but from the same "operational, not abstract" family
  // rather than the plain pulsing dot matrix alone.
  if (type === "status") return <TerminalIcon className="size-3.5" data-testid={testId} />;
  return null;
}

/** Tool-fallback-style blocks for the validated work streamed into the preview. */
export function GenerationActivity({ events }: { events?: GenerationEvent[] }) {
  // Earlier agentic turns persisted narration as activity. Render those
  // histories without the old BrainCircuit tool-style card too; new turns
  // keep narration directly in the assistant Markdown message.
  const visibleEvents = events?.filter((event) => event.type !== "reasoning");
  if (!visibleEvents?.length) return null;

  return (
    <div data-slot="generation-activity" className="mb-2 flex w-full flex-col text-left">
      {visibleEvents.map((event) => (
        <Collapsible key={event.id} defaultOpen={event.status === "running"} className="w-full">
          <CollapsibleTrigger
            data-slot="generation-activity-trigger"
            className="group/generation-activity text-muted-foreground hover:text-foreground flex w-full items-center justify-start gap-2 py-1 text-left text-sm transition-colors"
          >
            {event.status === "complete" ? (
              <CheckIcon className="size-4 shrink-0 text-emerald-500" aria-hidden data-testid="generation-activity-complete-icon" />
            ) : (
              <DotMatrix state={matrixState(event)} label={event.label} />
            )}
            <EventIcon type={event.type} />
            <span className="min-w-0 text-left">{event.label}</span>
            {event.detail && (
              <ChevronDownIcon className="size-3.5 transition-transform group-data-[state=open]/generation-activity:rotate-180" />
            )}
          </CollapsibleTrigger>
          {event.detail && (
            <CollapsibleContent className="overflow-hidden data-[state=closed]:animate-accordion-up data-[state=open]:animate-accordion-down">
              <div className="ms-6 mb-1 max-w-[calc(100%-1.5rem)] whitespace-pre-wrap break-words rounded-md bg-muted/50 px-2.5 py-2 text-left text-xs text-muted-foreground">
                {event.detail}
              </div>
            </CollapsibleContent>
          )}
        </Collapsible>
      ))}
    </div>
  );
}
