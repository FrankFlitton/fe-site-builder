import type { BrandProfile } from "@fe-site-builder/schema";

export interface ChatMessageInput {
  role: "user" | "assistant" | "system";
  content: string;
}

/**
 * Ollama Cloud streams a reasoning-capable model's chain-of-thought as
 * `message.thinking`, separate from `message.content`. Both can appear in
 * the same frame, so a single line may yield a reasoning chunk, a content
 * chunk, or both.
 */
export type StreamChatChunk =
  | { type: "content"; text: string }
  | { type: "reasoning"; text: string };

interface OllamaStreamPart {
  message?: { content?: string; thinking?: string };
  done?: boolean;
  error?: string;
}

function chunksFromStreamLine(line: string): StreamChatChunk[] {
  let part: unknown;
  try {
    part = JSON.parse(line);
  } catch {
    throw new Error("Chat stream contained an invalid JSON frame.");
  }

  if (typeof part !== "object" || part === null) {
    throw new Error("Chat stream contained an invalid response frame.");
  }

  const streamPart = part as OllamaStreamPart;
  if (typeof streamPart.error === "string" && streamPart.error) {
    throw new Error(streamPart.error);
  }

  const chunks: StreamChatChunk[] = [];
  if (typeof streamPart.message?.thinking === "string" && streamPart.message.thinking) {
    chunks.push({ type: "reasoning", text: streamPart.message.thinking });
  }
  if (typeof streamPart.message?.content === "string" && streamPart.message.content) {
    chunks.push({ type: "content", text: streamPart.message.content });
  }
  return chunks;
}

/**
 * The proxy's error responses (server/ollama-proxy.ts's `sendJson`) are
 * `{"error": "..."}` JSON bodies. Surface the human-readable message rather
 * than the raw JSON text — this now renders directly in the chat's error UI
 * (see ErrorPrimitive usage in components/assistant-ui/thread.tsx), so it
 * needs to read cleanly, not as `{"error":"..."}`.
 */
function errorMessageFromResponseText(text: string): string {
  try {
    const parsed = JSON.parse(text) as unknown;
    if (typeof parsed === "object" && parsed !== null && typeof (parsed as { error?: unknown }).error === "string") {
      return (parsed as { error: string }).error;
    }
  } catch {
    // Not a JSON body — fall through to the raw text.
  }
  return text;
}

export type OnboardingField =
  | "name"
  | "industryVerticals"
  | "offerings"
  | "audience"
  | "desiredAction"
  | "differentiator"
  | "voice"
  | "colorPreference"
  | "styleSignals";

export interface OnboardingCleanupResult {
  value: BrandProfile[OnboardingField];
  suggestions?: Partial<Pick<BrandProfile, OnboardingField>>;
}

function isOnboardingValue(field: OnboardingField, value: unknown): value is BrandProfile[OnboardingField] {
  return field === "industryVerticals" || field === "styleSignals"
    ? Array.isArray(value) && value.every((item) => typeof item === "string")
    : typeof value === "string";
}

function isSuggestions(value: unknown): value is Partial<Pick<BrandProfile, OnboardingField>> {
  if (value === undefined) return true;
  if (typeof value !== "object" || value === null) return false;
  return Object.entries(value).every(([field, suggestion]) =>
    ["name", "industryVerticals", "offerings", "audience", "desiredAction", "differentiator", "voice", "colorPreference", "styleSignals"].includes(field)
      && isOnboardingValue(field as OnboardingField, suggestion),
  );
}

/**
 * Cleans one optional onboarding answer. This deliberately uses a separate
 * endpoint from page generation: it returns one validated field and cannot
 * create chat messages, sections, or streamed brand items.
 */
export async function cleanupOnboardingAnswer(
  model: string,
  field: OnboardingField,
  answer: string,
  profile: BrandProfile,
  signal?: AbortSignal,
): Promise<OnboardingCleanupResult> {
  const response = await fetch("/api/onboarding-cleanup", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model, field, answer, profile }),
    signal,
  });

  const payload = (await response.json().catch(() => null)) as unknown;
  if (!response.ok) {
    const error = payload as { error?: unknown } | null;
    throw new Error(typeof error?.error === "string" ? error.error : `Request failed with status ${response.status}`);
  }
  if (typeof payload !== "object" || payload === null) {
    throw new Error("Cleanup response was not a JSON object.");
  }
  const result = payload as { field?: unknown; value?: unknown; suggestions?: unknown };
  if (result.field !== field || !isOnboardingValue(field, result.value) || !isSuggestions(result.suggestions)) {
    throw new Error("Cleanup response did not match the onboarding field.");
  }
  return { value: result.value, suggestions: result.suggestions };
}

/**
 * Streams a chat completion through the local /api/chat proxy (see
 * server/ollama-proxy.ts), which holds the real provider API key so it
 * never reaches the browser bundle. Yields content and (best-effort)
 * reasoning chunks as they arrive; a model that doesn't support reasoning
 * simply never yields a "reasoning" chunk.
 */
export async function* streamChat(
  model: string,
  messages: ChatMessageInput[],
  signal: AbortSignal,
): AsyncGenerator<StreamChatChunk> {
  const response = await fetch("/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model, messages, think: true }),
    signal,
  });

  if (!response.ok || !response.body) {
    const text = await response.text().catch(() => "");
    throw new Error(errorMessageFromResponseText(text) || `Request failed with status ${response.status}`);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let completed = false;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      let newlineIndex: number;
      while ((newlineIndex = buffer.indexOf("\n")) !== -1) {
        const line = buffer.slice(0, newlineIndex).trim();
        buffer = buffer.slice(newlineIndex + 1);
        if (!line) continue;
        yield* chunksFromStreamLine(line);
      }
    }

    // Decode the final partial UTF-8 sequence and accept a valid final
    // frame even if an intermediary/provider omitted its trailing newline.
    buffer += decoder.decode();
    const finalLine = buffer.trim();
    if (finalLine) {
      yield* chunksFromStreamLine(finalLine);
    }
    completed = true;
  } finally {
    // If parsing fails or the caller stops early, close the browser-side
    // response so the proxy can cancel its upstream provider stream.
    if (!completed) await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}
