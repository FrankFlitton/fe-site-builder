import type { IncomingMessage, ServerResponse } from "node:http";
import type { Plugin } from "vite";
import { Ollama, type Message } from "ollama";
import {
  SEARCH_STOCK_PHOTOS_TOOL,
  parseStockPhotoSearchInput,
  searchStockPhotos,
} from "./pexels.js";

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let data = "";
    req.on("data", (chunk) => (data += chunk));
    req.on("end", () => resolve(data));
    req.on("error", reject);
  });
}

interface ChatRequestBody {
  model: string;
  messages: { role: string; content: string }[];
}

interface OnboardingCleanupRequestBody {
  model: string;
  field: string;
  answer: string;
  profile?: Record<string, unknown>;
}

const ONBOARDING_FIELDS = new Set([
  "name", "industryVerticals", "offerings", "audience", "desiredAction",
  "differentiator", "voice", "colorPreference", "styleSignals",
]);

function onboardingCleanupPrompt(field: string, answer: string, profile?: Record<string, unknown>): Message[] {
  const listField = field === "industryVerticals" || field === "styleSignals";
  return [
    {
      role: "system",
      content: `Normalize one business-onboarding answer. Return JSON only in exactly this shape: {"field":"${field}","value":${listField ? "[\"short value\"]" : "\"short value\""},"suggestions"?:{}}. Keep the answer factual, concise, and do not invent information. ${listField ? "Value must be an array of concise strings." : "Value must be one concise string."} You may include suggestions only for later onboarding fields when they are strongly supported by the saved profile and answer; these are editable guesses, not facts.`,
    },
    { role: "user", content: `Saved profile: ${JSON.stringify(profile ?? {})}\n\nAnswer: ${answer}` },
  ];
}

function sendJson(res: ServerResponse, status: number, body: unknown) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json");
  res.end(JSON.stringify(body));
}

/**
 * Thin local proxy for LLM calls (Ollama Cloud today). Runs only inside
 * the Vite dev/preview server process, so the provider API key never
 * ships in the client bundle or crosses into the browser at all.
 */
// A single shared search term can't produce visually distinct photos for
// several different slots (e.g. a bento grid's 3-5 cards), so this is a
// bounded multi-round loop, not a single search — see systemPrompt.ts's
// stock-photo guidance for how the model is told to use it. Checked only
// between rounds, so a round's tool_calls are always fully answered (never
// left with an unresolved tool_call_id) even if that round pushes slightly
// past the nominal cap.
const MAX_STOCK_PHOTO_SEARCHES = 6;

const STOCK_PHOTO_PLANNER_PROMPT = `You are the asset-planning step for a website builder. Decide which image
slots need a real stock photo. Call search_stock_photos once for each distinct
slot, with concrete scene queries. Do not write a page, prose, or JSON.`;

/**
 * MiniMax's Ollama template serializes tool calls as marker-interleaved XML
 * instead of populating message.tool_calls. Parse that provider-specific
 * representation at the proxy boundary; never stream it to the UI.
 */
export function parseMiniMaxStockPhotoToolCalls(content: string): Record<string, unknown>[] {
  const normalized = content.replaceAll("]<]minimax[>[", "");
  return [...normalized.matchAll(
    /<invoke\s+name=["']search_stock_photos["']>([\s\S]*?)<\/invoke>/gi,
  )].flatMap((match) => {
    const field = (name: string) =>
      match[1].match(new RegExp(`<${name}>([\\s\\S]*?)<\\/${name}>`, "i"))?.[1]
        ?.trim();
    const query = field("query");
    if (!query) return [];
    const limitText = field("limit");
    const limit = limitText && /^\d+$/.test(limitText) ? Number(limitText) : undefined;
    const orientation = field("orientation");
    return [{
      query,
      ...(limit === undefined ? {} : { limit }),
      ...(orientation === undefined ? {} : { orientation }),
    }];
  });
}

/**
 * Gives a tool-capable model bounded opportunities to search for images
 * before the streamed page generation pass. Each tool response is
 * intentionally small: enough to choose a photo but not enough to let
 * asset-library context balloon. If a model does not support tools,
 * generation still proceeds.
 */
export async function enrichWithStockPhotoResults(
  ollama: Ollama,
  model: string,
  messages: Message[],
  pexelsApiKey: string | undefined,
): Promise<Message[]> {
  if (!pexelsApiKey) return messages;

  let workingMessages = messages;
  let searchesUsed = 0;
  let miniMaxToolResults: string[] | undefined;

  try {
    while (searchesUsed < MAX_STOCK_PHOTO_SEARCHES) {
      const decision = await ollama.chat({
        model,
        messages: [...workingMessages, { role: "system", content: STOCK_PHOTO_PLANNER_PROMPT }],
        stream: false,
        tools: [SEARCH_STOCK_PHOTOS_TOOL],
      });
      const toolCalls =
        decision.message.tool_calls?.filter(
          (call) => call.function.name === "search_stock_photos",
        ) ?? [];
      const miniMaxCalls = toolCalls.length === 0
        ? parseMiniMaxStockPhotoToolCalls(decision.message.content)
        : [];
      if (toolCalls.length === 0 && miniMaxCalls.length === 0) break;

      const toolArguments = toolCalls.length > 0
        ? toolCalls.map((call) => call.function.arguments)
        : miniMaxCalls;
      const isMiniMaxToolMarkup = toolCalls.length === 0;

      if (!isMiniMaxToolMarkup) workingMessages = [...workingMessages, decision.message];

      for (const arguments_ of toolArguments) {
        if (searchesUsed >= MAX_STOCK_PHOTO_SEARCHES) break;
        searchesUsed++;
        let content: string;
        try {
          const input = parseStockPhotoSearchInput(arguments_);
          const candidates = await searchStockPhotos(input, pexelsApiKey);
          content = JSON.stringify({ candidates });
        } catch (error) {
          // A stock-image failure must not prevent the user from receiving a
          // page. The model receives a tool result and can use a
          // placeholder/brand asset.
          content = JSON.stringify({
            candidates: [],
            error: error instanceof Error ? error.message : "Stock photo search failed.",
          });
        }
        if (isMiniMaxToolMarkup) {
          miniMaxToolResults = [...(miniMaxToolResults ?? []), content];
        } else {
          workingMessages = [
            ...workingMessages,
            { role: "tool", tool_name: "search_stock_photos", content },
          ];
        }
      }

      // The XML form contains all calls in one decision. Continuing its
      // planner loop would only make it emit the same markup again.
      if (isMiniMaxToolMarkup) break;
    }
  } catch {
    // Some locally selected models may not implement tool calling. Fall back to
    // the existing JSON-only generation flow rather than making them unusable.
    return messages;
  }

  if (!miniMaxToolResults) return workingMessages;

  return [
    ...messages,
    {
      role: "user",
      content: `Stock-photo search results (use candidates only if suitable):\n${miniMaxToolResults.join("\n")}\n\nReturn the requested page JSON now. Do not call tools or emit tool markup.`,
    },
  ];
}

export function ollamaProxyPlugin(
  apiKey: string | undefined,
  pexelsApiKey: string | undefined,
): Plugin {
  return {
    name: "ollama-proxy",
    configureServer(server) {
      server.middlewares.use("/api/onboarding-cleanup", async (req, res) => {
        if (req.method !== "POST") {
          sendJson(res, 405, { error: "Method not allowed" });
          return;
        }
        if (!apiKey) {
          sendJson(res, 500, { error: "OLLAMA_CLOUD_KEY is not set (add it to .env at the repo root)" });
          return;
        }
        let body: OnboardingCleanupRequestBody;
        try {
          body = JSON.parse(await readBody(req));
        } catch {
          sendJson(res, 400, { error: "Invalid JSON body" });
          return;
        }
        if (!body.model || !ONBOARDING_FIELDS.has(body.field) || !body.answer.trim()) {
          sendJson(res, 400, { error: "A model, supported field, and answer are required" });
          return;
        }
        try {
          const ollama = new Ollama({
            host: "https://ollama.com",
            headers: { Authorization: `Bearer ${apiKey}` },
          });
          const completion = await ollama.chat({
            model: body.model,
            messages: onboardingCleanupPrompt(body.field, body.answer, body.profile),
            stream: false,
            format: "json",
          });
          const parsed = JSON.parse(completion.message.content) as unknown;
          if (typeof parsed !== "object" || parsed === null) throw new Error("Cleanup model returned invalid JSON");
          const result = parsed as { field?: unknown; value?: unknown; suggestions?: unknown };
          const needsList = body.field === "industryVerticals" || body.field === "styleSignals";
          const validValue = needsList
            ? Array.isArray(result.value) && result.value.every((item) => typeof item === "string")
            : typeof result.value === "string";
          const validSuggestions = result.suggestions === undefined || (
            typeof result.suggestions === "object" && result.suggestions !== null &&
            Object.entries(result.suggestions).every(([field, value]) => {
              const isList = field === "industryVerticals" || field === "styleSignals";
              return ONBOARDING_FIELDS.has(field) && (isList
                ? Array.isArray(value) && value.every((item) => typeof item === "string")
                : typeof value === "string");
            })
          );
          if (result.field !== body.field || !validValue || !validSuggestions) throw new Error("Cleanup model returned an invalid value");
          sendJson(res, 200, { field: result.field, value: result.value, suggestions: result.suggestions });
        } catch (error) {
          sendJson(res, 502, { error: error instanceof Error ? error.message : "Cleanup request failed" });
        }
      });

      server.middlewares.use("/api/chat", async (req, res) => {
        if (req.method !== "POST") {
          sendJson(res, 405, { error: "Method not allowed" });
          return;
        }
        if (!apiKey) {
          sendJson(res, 500, {
            error: "OLLAMA_CLOUD_KEY is not set (add it to .env at the repo root)",
          });
          return;
        }

        let body: ChatRequestBody;
        try {
          body = JSON.parse(await readBody(req));
        } catch {
          sendJson(res, 400, { error: "Invalid JSON body" });
          return;
        }

        const ollama = new Ollama({
          host: "https://ollama.com",
          headers: { Authorization: `Bearer ${apiKey}` },
        });

        try {
          const messages = await enrichWithStockPhotoResults(
            ollama,
            body.model,
            body.messages,
            pexelsApiKey,
          );

          const stream = await ollama.chat({
            model: body.model,
            messages,
            stream: true,
            // Every request from this app expects a single JSON object back
            // (see src/llm/systemPrompt.ts) — there is no plain-chat mode.
            format: "json",
          });

          res.statusCode = 200;
          res.setHeader("Content-Type", "application/x-ndjson");

          req.on("close", () => {
            (stream as { abort?: () => void }).abort?.();
          });

          for await (const part of stream) {
            res.write(JSON.stringify(part) + "\n");
          }
          res.end();
        } catch (error) {
          if (!res.headersSent) {
            sendJson(res, 502, {
              error: error instanceof Error ? error.message : "Unknown error from Ollama",
            });
          } else {
            res.write(
              JSON.stringify({
                error: error instanceof Error ? error.message : "Unknown error from Ollama",
              }) + "\n",
            );
            res.end();
          }
        }
      });
    },
  };
}
