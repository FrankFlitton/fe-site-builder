import { query, type Options } from "@anthropic-ai/claude-agent-sdk";
import { toBrandCapsule, type BrandProfile } from "@fe-site-builder/schema";
import { AGENT_TOOLS, BLOCKED_AGENT_TOOLS, FRONTEND_DESIGN_PLUGIN, MAX_AGENT_TURNS, SITE_VALIDATOR_PLUGIN } from "./constants";
import { pexelsMcpServer } from "./pexels";
import { AGENT_SYSTEM_PROMPT } from "./systemPrompt";
import { validatorMcpServer } from "./validator";

export type AgentRunRequest = { prompt: string; projectDir: string; chatId: string; revision: number; businessContext?: BrandProfile; signal?: AbortSignal };
export type AgentRunEvent =
  | { type: "status"; text: string }
  // Ordinary model narration only. Extended thinking is never forwarded.
  | { type: "reasoning"; text: string }
  | { type: "tool"; name: string; input?: unknown };
export interface AgentRunner { run(request: AgentRunRequest): AsyncIterable<AgentRunEvent>; }

/** Explicit capability boundary for a future Claude Agent SDK adapter. */
export const agentSkillCatalog = [
  { name: "project", purpose: "Read, list, search, write, and edit only files inside the staging project." },
  { name: "design", purpose: "Use ordinary static HTML, local CSS, and semantic tokens." },
  { name: "validation", purpose: "Finish with manifest.json and at least one valid page." },
] as const;

/** Server-only Agent SDK adapter, constrained to the staged project. */
export class ClaudeAgentRunner implements AgentRunner {
  // Each turn stages into a fresh directory (see AgenticProjectService.createStaging),
  // so the only continuity a chat has across turns is this session id — without
  // it every prompt starts a cold Claude session with no memory of prior turns.
  private readonly sessionIds = new Map<string, string>();

  constructor(private readonly apiKey: string, private readonly model?: string, private readonly pexelsApiKey?: string) {}

  async *run(request: AgentRunRequest): AsyncIterable<AgentRunEvent> {
    const abortController = new AbortController();
    const abort = () => abortController.abort();
    request.signal?.addEventListener("abort", abort, { once: true });
    try {
      const resume = this.sessionIds.get(request.chatId);
      const pexels = this.pexelsApiKey ? pexelsMcpServer(this.pexelsApiKey) : undefined;
      const validator = validatorMcpServer();
      const options: Options = {
        abortController,
        cwd: request.projectDir,
        model: this.model,
        tools: AGENT_TOOLS,
        allowedTools: [
          ...AGENT_TOOLS,
          "mcp__validator__check_page_html",
          ...(pexels ? ["mcp__pexels__search_stock_photos"] : []),
        ],
        disallowedTools: BLOCKED_AGENT_TOOLS,
        permissionMode: "acceptEdits",
        maxTurns: MAX_AGENT_TURNS,
        settingSources: [],
        strictMcpConfig: true,
        plugins: [
          { type: "local", path: FRONTEND_DESIGN_PLUGIN, skipMcpDiscovery: true },
          { type: "local", path: SITE_VALIDATOR_PLUGIN, skipMcpDiscovery: true },
        ],
        skills: ["frontend-design:frontend-design", "site-validator:site-validator"],
        mcpServers: { validator, ...(pexels ? { pexels } : {}) },
        systemPrompt: { type: "preset", preset: "claude_code", append: AGENT_SYSTEM_PROMPT },
        env: { ...process.env, ANTHROPIC_API_KEY: this.apiKey, CLAUDE_AGENT_SDK_CLIENT_APP: "fe-site-builder" },
        ...(resume ? { resume } : {}),
      };
      const businessContext = JSON.stringify(toBrandCapsule(request.businessContext ?? {}));
      const prompt = `${request.prompt}\n\nCanonical business context (retrieved by the API from SQLite):\n${businessContext}`;
      for await (const event of query({ prompt, options })) {
        if (event.type === "assistant") {
          this.sessionIds.set(request.chatId, event.session_id);
          const text = event.message.content.filter((block) => block.type === "text").map((block) => block.text).join("\n").trim();
          if (text) yield { type: "reasoning", text };
          for (const block of event.message.content) {
            if (block.type === "tool_use") {
              yield { type: "tool", name: block.name, input: block.input };
            }
          }
        } else if (event.type === "result") {
          this.sessionIds.set(request.chatId, event.session_id);
          if (event.subtype !== "success") throw new Error(event.errors.join("\n") || "Claude generation failed.");
          yield { type: "status", text: "Validating generated project" };
        } else if (event.type === "system" && event.subtype === "init") {
          this.sessionIds.set(request.chatId, event.session_id);
          yield { type: "status", text: "Claude is planning the site" };
        }
      }
    } finally {
      request.signal?.removeEventListener("abort", abort);
    }
  }
}
