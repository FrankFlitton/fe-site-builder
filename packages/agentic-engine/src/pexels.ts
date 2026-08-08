import { createSdkMcpServer, tool } from "@anthropic-ai/claude-agent-sdk";
import { z } from "zod";

const pexelsInput = z.object({
  query: z.string().trim().min(3).max(160),
  orientation: z.enum(["landscape", "portrait", "square"]).optional(),
  limit: z.number().int().min(1).max(8).optional(),
});

type PexelsPhoto = {
  id: number;
  width: number;
  height: number;
  url: string;
  photographer: string;
  photographer_url: string;
  alt: string;
  src: { large2x: string; landscape: string; portrait: string };
};

export async function searchPexels(input: z.infer<typeof pexelsInput>, accessKey: string) {
  const url = new URL("https://api.pexels.com/v1/search");
  url.searchParams.set("query", input.query);
  url.searchParams.set("per_page", String(input.limit ?? 6));
  if (input.orientation) url.searchParams.set("orientation", input.orientation);
  const response = await fetch(url, { headers: { Authorization: accessKey } });
  if (!response.ok) throw new Error(`Pexels search failed (${response.status}).`);
  const payload = await response.json() as { photos?: PexelsPhoto[] };
  return (payload.photos ?? []).map((photo) => ({
    id: `pexels:${photo.id}`,
    imageUrl: input.orientation === "portrait" ? photo.src.portrait : input.orientation === "landscape" ? photo.src.landscape : photo.src.large2x,
    alt: photo.alt || "Pexels photo",
    width: photo.width,
    height: photo.height,
    credit: { provider: "Pexels", photographerName: photo.photographer, photographerUrl: photo.photographer_url, providerUrl: photo.url },
  }));
}

export function pexelsMcpServer(accessKey: string) {
  return createSdkMcpServer({
    name: "pexels",
    instructions: "Search Pexels for a concrete scene when the page benefits from a photograph. The returned URL is the only permitted remote image URL. Preserve the credit metadata in visible page attribution.",
    alwaysLoad: true,
    tools: [tool("search_stock_photos", "Search Pexels for concrete, credited stock photography. Use before placing a stock photo in a generated page.", pexelsInput.shape, async (input) => ({
      content: [{ type: "text", text: JSON.stringify(await searchPexels(input, accessKey)) }],
    }), { alwaysLoad: true })],
  });
}
