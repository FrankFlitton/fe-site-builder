export interface ChatMessageInput {
  role: "user" | "assistant" | "system";
  content: string;
}

interface OllamaStreamPart {
  message?: { content?: string };
  done?: boolean;
  error?: string;
}

/**
 * Streams a chat completion through the local /api/chat proxy (see
 * server/ollama-proxy.ts), which holds the real provider API key so it
 * never reaches the browser bundle. Yields text chunks as they arrive.
 */
export async function* streamChat(
  model: string,
  messages: ChatMessageInput[],
  signal: AbortSignal,
): AsyncGenerator<string> {
  const response = await fetch("/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model, messages }),
    signal,
  });

  if (!response.ok || !response.body) {
    const text = await response.text().catch(() => "");
    throw new Error(text || `Request failed with status ${response.status}`);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    let newlineIndex: number;
    while ((newlineIndex = buffer.indexOf("\n")) !== -1) {
      const line = buffer.slice(0, newlineIndex).trim();
      buffer = buffer.slice(newlineIndex + 1);
      if (!line) continue;

      const part = JSON.parse(line) as OllamaStreamPart;
      if (part.error) throw new Error(part.error);
      if (part.message?.content) yield part.message.content;
    }
  }
}
