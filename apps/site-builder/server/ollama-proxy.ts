import type { Plugin } from "vite";
import { Ollama, type Message } from "ollama";
import { readRequestBody, sendJson } from "./http.js";
import { ONBOARDING_FIELDS } from "./constants.js";
import { enrichWithStockPhotoResults } from "./stockPhotoEnrichment.js";

interface ChatRequestBody {
  model: string;
  messages: { role: string; content: string }[];
  think?: boolean;
}

interface OnboardingCleanupRequestBody {
  model: string;
  field: string;
  answer: string;
  profile?: Record<string, unknown>;
}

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

/**
 * Thin local proxy for LLM calls (Ollama Cloud today). Runs only inside
 * the Vite dev/preview server process, so the provider API key never
 * ships in the client bundle or crosses into the browser at all.
 */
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
          body = JSON.parse(await readRequestBody(req));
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
          body = JSON.parse(await readRequestBody(req));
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
            // Every page-changing request from this app expects valid JSON
            // (an array of stream items; see src/llm/systemPrompt.ts). Live
            // testing confirmed `think` and `format: "json"` combine cleanly
            // on Ollama Cloud for both models this app offers — reasoning
            // streams separately via message.thinking, content stays valid
            // JSON.
            format: "json",
            think: body.think ?? true,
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
