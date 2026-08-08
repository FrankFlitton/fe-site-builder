import type { ThreadMessageLike } from "@assistant-ui/react";
import type { ChatMessage } from "@/store/sessions";

export const convertMessage = (message: ChatMessage): ThreadMessageLike => ({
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
