import type { Tool } from "ollama";

const PEXELS_API_BASE_URL = "https://api.pexels.com/v1/search";
const MAX_RESULTS = 8;

export type StockPhotoOrientation = "landscape" | "portrait" | "square";

export interface SearchStockPhotosInput {
  query: string;
  orientation?: StockPhotoOrientation;
  limit?: number;
}

export interface StockPhotoCredit {
  provider: "Pexels";
  photographerName: string;
  photographerUrl: string;
  providerUrl: string;
}

export interface StockPhotoCandidate {
  id: string;
  provider: "pexels";
  imageUrl: string;
  alt: string;
  width: number;
  height: number;
  color?: string;
  credit: StockPhotoCredit;
}

interface PexelsPhoto {
  id: number;
  width: number;
  height: number;
  url: string;
  photographer: string;
  photographer_url: string;
  avg_color: string | null;
  alt: string;
  src: {
    large2x: string;
    landscape: string;
    portrait: string;
  };
}

interface PexelsSearchResponse {
  photos: PexelsPhoto[];
}

export const SEARCH_STOCK_PHOTOS_TOOL: Tool = {
  type: "function",
  function: {
    name: "search_stock_photos",
    description:
      "Search Pexels for high-quality stock photos. Use this before building a page when a section needs a photo and no suitable user-provided brand asset is available. Search for a concrete scene, not an abstract design style. The result contains image URLs and the exact credit metadata that must accompany a selected image.",
    parameters: {
      type: "object",
      required: ["query"],
      properties: {
        query: {
          type: "string",
          description:
            "A concise, concrete scene description, such as 'florist arranging wildflowers in sunlit studio'.",
        },
        orientation: {
          type: "string",
          enum: ["landscape", "portrait", "square"],
          description: "Preferred crop for the intended section.",
        },
        limit: {
          type: "number",
          description: "Number of candidates to return (1–8, defaults to 6).",
        },
      },
    },
  },
};

function isOrientation(value: unknown): value is StockPhotoOrientation {
  return value === "landscape" || value === "portrait" || value === "square";
}

export function parseStockPhotoSearchInput(value: unknown): SearchStockPhotosInput {
  if (typeof value !== "object" || value === null) {
    throw new Error("Stock photo search arguments must be an object.");
  }

  const args = value as Record<string, unknown>;
  const query = typeof args.query === "string" ? args.query.trim().replace(/\s+/g, " ") : "";
  if (query.length < 3 || query.length > 160) {
    throw new Error("Stock photo search query must contain 3–160 characters.");
  }

  if (args.orientation !== undefined && !isOrientation(args.orientation)) {
    throw new Error("Stock photo orientation must be landscape, portrait, or square.");
  }

  const requestedLimit = typeof args.limit === "number" ? Math.floor(args.limit) : 6;
  const limit = Math.min(Math.max(requestedLimit, 1), MAX_RESULTS);

  return { query, orientation: args.orientation, limit };
}

function toCandidate(
  photo: PexelsPhoto,
  orientation: StockPhotoOrientation | undefined,
): StockPhotoCandidate {
  const imageUrl =
    orientation === "portrait"
      ? photo.src.portrait
      : orientation === "landscape"
        ? photo.src.landscape
        : photo.src.large2x;
  return {
    id: `pexels:${photo.id}`,
    provider: "pexels",
    imageUrl,
    alt: photo.alt || "Pexels photo",
    width: photo.width,
    height: photo.height,
    color: photo.avg_color ?? undefined,
    credit: {
      provider: "Pexels",
      photographerName: photo.photographer,
      photographerUrl: photo.photographer_url,
      providerUrl: photo.url,
    },
  };
}

/** Searches Pexels and returns only the fields the model needs to choose a credited image. */
export async function searchStockPhotos(
  input: SearchStockPhotosInput,
  accessKey: string,
): Promise<StockPhotoCandidate[]> {
  const url = new URL(PEXELS_API_BASE_URL);
  url.searchParams.set("query", input.query);
  url.searchParams.set("per_page", String(input.limit ?? 6));
  if (input.orientation) url.searchParams.set("orientation", input.orientation);

  const response = await fetch(url, {
    headers: {
      Authorization: accessKey,
    },
  });

  if (!response.ok) {
    const details = await response.text().catch(() => "");
    throw new Error(`Pexels search failed (${response.status})${details ? `: ${details}` : ""}`);
  }

  const payload = (await response.json()) as PexelsSearchResponse;
  return payload.photos.map((photo) => toCandidate(photo, input.orientation));
}
