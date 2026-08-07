import { afterEach, describe, expect, it, vi } from "vitest";
import { parseStockPhotoSearchInput, searchStockPhotos } from "./pexels";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("parseStockPhotoSearchInput", () => {
  it("normalizes a valid tool call and caps its result count", () => {
    expect(
      parseStockPhotoSearchInput({
        query: "  florist   arranging  wildflowers ",
        orientation: "portrait",
        limit: 42,
      }),
    ).toEqual({
      query: "florist arranging wildflowers",
      orientation: "portrait",
      limit: 8,
    });
  });

  it("rejects unhelpful or invalid tool arguments", () => {
    expect(() => parseStockPhotoSearchInput({ query: "no" })).toThrow("3–160");
    expect(() =>
      parseStockPhotoSearchInput({ query: "a suitable search phrase", orientation: "wide" }),
    ).toThrow("orientation");
  });
});

describe("searchStockPhotos", () => {
  it("uses the Pexels search endpoint and maps a credited landscape candidate", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        photos: [
          {
            id: 123,
            width: 3000,
            height: 2000,
            url: "https://www.pexels.com/photo/example-123/",
            photographer: "Ada Photographer",
            photographer_url: "https://www.pexels.com/@ada",
            avg_color: "#123456",
            alt: "A sunlit florist studio",
            src: {
              large2x: "https://images.pexels.com/large.jpg",
              landscape: "https://images.pexels.com/landscape.jpg",
              portrait: "https://images.pexels.com/portrait.jpg",
            },
          },
        ],
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const candidates = await searchStockPhotos(
      { query: "florist studio", orientation: "landscape", limit: 1 },
      "test-key",
    );

    expect(fetchMock).toHaveBeenCalledWith(
      expect.objectContaining({
        hostname: "api.pexels.com",
        pathname: "/v1/search",
        search: "?query=florist+studio&per_page=1&orientation=landscape",
      }),
      { headers: { Authorization: "test-key" } },
    );
    expect(candidates).toEqual([
      {
        id: "pexels:123",
        provider: "pexels",
        imageUrl: "https://images.pexels.com/landscape.jpg",
        alt: "A sunlit florist studio",
        width: 3000,
        height: 2000,
        color: "#123456",
        credit: {
          provider: "Pexels",
          photographerName: "Ada Photographer",
          photographerUrl: "https://www.pexels.com/@ada",
          providerUrl: "https://www.pexels.com/photo/example-123/",
        },
      },
    ]);
  });
});
