import { afterEach, describe, expect, it, vi } from "vitest";
import type { Message, Ollama } from "ollama";
import { enrichWithStockPhotoResults, parseMiniMaxStockPhotoToolCalls } from "./stockPhotoEnrichment.js";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("parseMiniMaxStockPhotoToolCalls", () => {
  it("extracts marker-interleaved MiniMax XML calls", () => {
    const content = `]<]minimax[>[<tool_call>]<]minimax[>[<invoke name="search_stock_photos">]<]minimax[>[<limit>5</limit>]<]minimax[>[<orientation>landscape</orientation>]<]minimax[>[<query>holiday lights porch</query>]<]minimax[>[</invoke>] <]minimax[>[</tool_call>`;

    expect(parseMiniMaxStockPhotoToolCalls(content)).toEqual([
      { query: "holiday lights porch", limit: 5, orientation: "landscape" },
    ]);
  });

  it("ignores ordinary assistant text and incomplete tool markup", () => {
    expect(parseMiniMaxStockPhotoToolCalls("I'll build a page.")).toEqual([]);
    expect(parseMiniMaxStockPhotoToolCalls('<invoke name="search_stock_photos"></invoke>')).toEqual([]);
  });
});

describe("enrichWithStockPhotoResults", () => {
  it("returns native tool candidates without leaking the planner instruction into page generation", async () => {
    const chat = vi.fn()
      .mockResolvedValueOnce({
        message: {
          role: "assistant",
          content: "",
          tool_calls: [{
            function: {
              name: "search_stock_photos",
              arguments: { query: "holiday wreath on a country door", orientation: "landscape", limit: 3 },
            },
          }],
        },
      })
      .mockResolvedValueOnce({ message: { role: "assistant", content: "All image slots are covered." } });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        photos: [{
          id: 123,
          width: 3000,
          height: 2000,
          url: "https://www.pexels.com/photo/example-123/",
          photographer: "Ada Photographer",
          photographer_url: "https://www.pexels.com/@ada",
          avg_color: "#123456",
          alt: "A holiday wreath on a country door",
          src: {
            large2x: "https://images.pexels.com/large.jpg",
            landscape: "https://images.pexels.com/landscape.jpg",
            portrait: "https://images.pexels.com/portrait.jpg",
          },
        }],
      }),
    }));
    const messages: Message[] = [
      { role: "system", content: "Write the requested page JSON." },
      { role: "user", content: "Add photos to every bento cell." },
    ];

    const result = await enrichWithStockPhotoResults(
      { chat } as unknown as Ollama,
      "test-model",
      messages,
      "test-key",
    );

    expect(chat).toHaveBeenCalledTimes(2);
    expect(chat.mock.calls[0]?.[0].messages).toEqual(expect.arrayContaining([
      expect.objectContaining({ content: expect.stringContaining("asset-planning step") }),
    ]));
    expect(chat.mock.calls[0]?.[0].messages).not.toEqual(expect.arrayContaining([
      expect.objectContaining({ content: "Write the requested page JSON." }),
    ]));
    expect(result).toHaveLength(3);
    expect(result.slice(0, 2)).toEqual(messages);
    expect(result[2]).toMatchObject({
      role: "user",
      content: expect.stringContaining("https://images.pexels.com/landscape.jpg"),
    });
    expect(result[2]?.content).toContain("replace every targeted item's complete image object");
    expect(result.some((message) => message.content.includes("asset-planning step"))).toBe(false);
  });
});
