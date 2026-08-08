export type ProviderId = "ollama" | "anthropic" | "openai";

export interface ModelOption {
  id: string;
  provider: ProviderId;
  label: string;
}

/**
 * Only Ollama Cloud is wired up right now (see server/ollama-proxy.ts).
 * Anthropic/OpenAI options can be appended here once their proxy routes
 * exist — the selector and store already support multiple providers.
 */
export const MODEL_OPTIONS: ModelOption[] = [
  { id: "minimax-m3:cloud", provider: "ollama", label: "MiniMax M3 (Ollama Cloud)" },
  { id: "gpt-oss:120b-cloud", provider: "ollama", label: "GPT-OSS 120B (Ollama Cloud)" },
];

export const DEFAULT_MODEL_ID: string = MODEL_OPTIONS[0]!.id;

/**
 * The agentic HTML path has no per-request model choice — it always runs
 * through the server's fixed CLAUDE_AGENT_MODEL (see AGENTS.md). This entry
 * exists only so the merged model/mode selector can show it as a group
 * alongside the structured models; selecting it just switches generationMode.
 */
export const AGENT_MODEL_OPTIONS: ModelOption[] = [
  { id: "claude-haiku", provider: "anthropic", label: "Claude Haiku" },
];
