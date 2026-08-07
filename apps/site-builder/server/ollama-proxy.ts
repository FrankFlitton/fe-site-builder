import type { IncomingMessage, ServerResponse } from "node:http";
import type { Plugin } from "vite";
import { Ollama } from "ollama";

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
export function ollamaProxyPlugin(apiKey: string | undefined): Plugin {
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
          const stream = await ollama.chat({
            model: body.model,
            messages: body.messages,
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
