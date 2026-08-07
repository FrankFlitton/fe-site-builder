import { describe, expect, it } from "vitest";
import { parseMiniMaxStockPhotoToolCalls } from "./ollama-proxy";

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
