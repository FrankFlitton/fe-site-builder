"use client";

import {
  CheckIcon,
  ChevronDownIcon,
  PaletteIcon,
  PanelsTopLeftIcon,
  TagIcon,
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
  if (type === "section") return <PanelsTopLeftIcon className="size-3.5" />;
  if (type === "theme") return <PaletteIcon className="size-3.5" />;
  if (type === "brand") return <TagIcon className="size-3.5" />;
  return null;
}

/** Tool-fallback-style blocks for the validated work streamed into the preview. */
export function GenerationActivity({ events }: { events?: GenerationEvent[] }) {
  if (!events?.length) return null;

  return (
    <div data-slot="generation-activity" className="mb-2 flex flex-col">
      {events.map((event) => (
        <Collapsible key={event.id} defaultOpen={event.status === "running"}>
          <CollapsibleTrigger
            data-slot="generation-activity-trigger"
            className="group/generation-activity text-muted-foreground hover:text-foreground flex w-fit items-center gap-2 py-1 text-sm transition-colors"
          >
            {event.type === "status" ? (
              <DotMatrix state={matrixState(event)} label={event.label} />
            ) : event.status === "complete" ? (
              <CheckIcon className="size-4 shrink-0 text-emerald-500" aria-hidden />
            ) : (
              <DotMatrix state={matrixState(event)} label={event.label} />
            )}
            <EventIcon type={event.type} />
            <span>{event.label}</span>
            {event.detail && (
              <ChevronDownIcon className="size-3.5 transition-transform group-data-[state=open]/generation-activity:rotate-180" />
            )}
          </CollapsibleTrigger>
          {event.detail && (
            <CollapsibleContent className="overflow-hidden data-[state=closed]:animate-accordion-up data-[state=open]:animate-accordion-down">
              <div className="ms-6 mb-1 rounded-md bg-muted/50 px-2.5 py-2 text-xs text-muted-foreground">
                {event.detail}
              </div>
            </CollapsibleContent>
          )}
        </Collapsible>
      ))}
    </div>
  );
}
