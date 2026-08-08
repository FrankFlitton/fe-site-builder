import type { Ollama, Message } from "ollama";
import { SEARCH_STOCK_PHOTOS_TOOL, parseStockPhotoSearchInput, searchStockPhotos } from "./pexels.js";
import { MAX_STOCK_PHOTO_SEARCHES, STOCK_PHOTO_PLANNER_PROMPT } from "./constants.js";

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

  // The page-generation system prompt correctly forbids tool markup in the
  // final response. Do not reuse it for planning, though: it conflicts with
  // the planner's instruction to call the search tool and makes tool use
  // model-dependent. The current-page context lives in the user message, so
  // keep that (and chat history) while swapping in the planner contract.
  let workingMessages: Message[] = [
    { role: "system", content: STOCK_PHOTO_PLANNER_PROMPT },
    ...messages.filter((message) => message.role !== "system"),
  ];
  let searchesUsed = 0;
  const stockPhotoResults: string[] = [];

  try {
    while (searchesUsed < MAX_STOCK_PHOTO_SEARCHES) {
      const decision = await ollama.chat({
        model,
        messages: workingMessages,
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
        stockPhotoResults.push(content);
        if (!isMiniMaxToolMarkup) {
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

  if (stockPhotoResults.length === 0) return messages;

  // The planning exchange is deliberately not included in the generation
  // context. Surface only the curated candidates, consistently for native and
  // MiniMax tool-call formats, then explicitly resume the page-generation
  // contract.
  return [
    ...messages,
    {
      role: "user",
      content: `Stock-photo search results (use candidates only if suitable):\n${stockPhotoResults.join("\n")}\n\nReturn the requested page JSON now. Do not call tools or emit tool markup. When updating an image bento grid, replace every targeted item's complete image object with one of these candidates, including src, alt, stockPhotoId, and credit.`,
    },
  ];
}
