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
/**
 * Gives a tool-capable model one bounded opportunity to search for an image
 * before the streamed page generation pass. The tool response is intentionally
 * small: it is enough to choose a photo but cannot cause asset-library context
 * to balloon. If a model does not support tools, generation still proceeds.
 */
async function enrichWithStockPhotoResults(
  ollama: Ollama,
  model: string,
  messages: Message[],
  pexelsApiKey: string | undefined,
): Promise<Message[]> {
  if (!pexelsApiKey) return messages;

  try {
    const decision = await ollama.chat({
      model,
      messages,
      stream: false,
      tools: [SEARCH_STOCK_PHOTOS_TOOL],
    });
    const toolCall = decision.message.tool_calls?.find(
      (call) => call.function.name === "search_stock_photos",
    );
    if (!toolCall) return messages;

    let content: string;
    try {
      const input = parseStockPhotoSearchInput(toolCall.function.arguments);
      const candidates = await searchStockPhotos(input, pexelsApiKey);
      content = JSON.stringify({ candidates });
    } catch (error) {
      // A stock-image failure must not prevent the user from receiving a page.
      // The model receives a tool result and can use a placeholder/brand asset.
      content = JSON.stringify({
        candidates: [],
        error: error instanceof Error ? error.message : "Stock photo search failed.",
      });
    }

    return [
      ...messages,
      decision.message,
      { role: "tool", tool_name: "search_stock_photos", content },
    ];
  } catch {
    // Some locally selected models may not implement tool calling. Fall back to
    // the existing JSON-only generation flow rather than making them unusable.
    return messages;
  }
}

export function ollamaProxyPlugin(
  apiKey: string | undefined,
  pexelsApiKey: string | undefined,
): Plugin {
  return {
    name: "ollama-proxy",
    configureServer(server) {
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
