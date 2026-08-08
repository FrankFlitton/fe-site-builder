export type GenerationEventType = "status" | "section" | "theme" | "brand" | "reasoning" | "tool";
export type GenerationEventStatus = "running" | "complete" | "error";

/** A visible, persisted record of work applied during one assistant turn. */
export interface GenerationEvent {
  id: string;
  type: GenerationEventType;
  status: GenerationEventStatus;
  label: string;
  detail?: string;
  createdAt: number;
}

export type GenerationEventInput = Omit<GenerationEvent, "id" | "createdAt">;
