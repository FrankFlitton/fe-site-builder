import type { ServerResponse } from "node:http";
import { ProjectValidationError, type AgenticProjectService, type AgentRunner } from "@fe-site-builder/agentic-engine";
import { isAgenticManifest, isEditorCommand, type AgenticRevision } from "@fe-site-builder/schema";
import type { SiteBuilderStorage } from "@fe-site-builder/storage";
import { json, record } from "../http";
import { AGENTIC_VALIDATION_RETRY_ATTEMPTS } from "../constants";

export async function seed(response: ServerResponse, projects: AgenticProjectService, chatId: string, input: unknown): Promise<void> {
  const parsed = record(input);
  if (!parsed || !isAgenticManifest(parsed.manifest) || !record(parsed.pages)) return json(response, 400, { error: "Valid manifest and pages are required" });
  const pageInput = record(parsed.pages)!;
  const pages = Object.fromEntries(Object.entries(pageInput).filter((entry): entry is [string, string] => typeof entry[1] === "string"));
  json(response, 201, await projects.seed(chatId, parsed.manifest, pages));
}

export async function applyCommands(response: ServerResponse, projects: AgenticProjectService, chatId: string, input: unknown): Promise<void> {
  const parsed = record(input);
  const commands = parsed && Array.isArray(parsed.commands) ? parsed.commands : parsed?.command === undefined ? undefined : [parsed.command];
  if (!parsed || typeof parsed.expectedRevision !== "number" || typeof parsed.pageId !== "string"
    || !commands?.length || !commands.every(isEditorCommand)) {
    return json(response, 400, { error: "expectedRevision, pageId and one or more valid commands are required" });
  }
  json(response, 201, await projects.applyEditorCommands(chatId, parsed.expectedRevision, parsed.pageId, commands));
}

export async function generate(
  response: ServerResponse,
  projects: AgenticProjectService,
  storage: SiteBuilderStorage,
  agentRunner: AgentRunner | undefined,
  chatId: string,
  input: unknown,
): Promise<void> {
  const parsed = record(input);
  if (!parsed || typeof parsed.prompt !== "string") return json(response, 400, { error: "prompt is required" });
  if (!agentRunner) return json(response, 501, { error: "Claude Agent SDK adapter is not configured on this API server." });
  const expectedRevision = typeof parsed.expectedRevision === "number" ? parsed.expectedRevision : storage.activeRevision(chatId)?.revision ?? 0;
  const staging = await projects.createStaging(chatId, expectedRevision);
  const controller = new AbortController();
  response.once("close", () => controller.abort());
  response.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache", connection: "keep-alive" });
  const send = (event: string, data: unknown) => response.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  try {
    const businessContext = storage.getBusinessContext();
    let revision: AgenticRevision | undefined;
    let prompt = parsed.prompt;
    // The agent has its own validator MCP tool and is instructed to
    // self-check before finishing (see agentic-engine's site-validator
    // skill), so this loop is a safety net for whatever it still
    // misses, not the primary defense. Only a validation failure is
    // worth a same-session retry with the specific error fed back —
    // any other error (network, abort, a genuine generation failure)
    // propagates immediately, same as before.
    for (let attempt = 1; attempt <= AGENTIC_VALIDATION_RETRY_ATTEMPTS; attempt++) {
      for await (const event of agentRunner.run({ prompt, projectDir: staging.path, chatId, revision: staging.baseRevision + 1, businessContext, signal: controller.signal })) send(event.type, event);
      try {
        revision = await projects.promoteStaging(chatId, staging.path, staging.baseRevision, "agent");
        break;
      } catch (error) {
        if (!(error instanceof ProjectValidationError) || attempt === AGENTIC_VALIDATION_RETRY_ATTEMPTS) throw error;
        prompt = `Your last output failed validation: ${error.message}\n\nRead the affected file(s) and fix this specific problem — keep everything else as it was.`;
        send("status", { text: "That didn't pass validation — fixing it…" });
      }
    }
    send("agentic-revision", revision);
  } catch (error) {
    await projects.discardStaging(chatId, staging.path);
    send("error", { message: error instanceof Error ? error.message : "Agent generation failed", recoverable: true });
  }
  response.end();
}
