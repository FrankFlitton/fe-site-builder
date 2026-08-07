import { afterEach, describe, expect, it, vi } from "vitest";
import { streamChat } from "./client";

function makeStreamResponse(lines: string[]) {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const line of lines) controller.enqueue(encoder.encode(line + "\n"));
      controller.close();
    },
  });
  return { ok: true, body, text: async () => lines.join("\n") } as Response;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("streamChat", () => {
  it("yields text chunks parsed from NDJSON lines", async () => {
    const lines = [
      JSON.stringify({ message: { content: "Hel" } }),
      JSON.stringify({ message: { content: "lo" } }),
      JSON.stringify({ done: true }),
    ];
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(makeStreamResponse(lines)));

    const chunks: string[] = [];
    for await (const chunk of streamChat(
      "minimax-m3:cloud",
      [{ role: "user", content: "hi" }],
      new AbortController().signal,
    )) {
      chunks.push(chunk);
    }

    expect(chunks.join("")).toBe("Hello");
  });

  it("throws when the response is not ok", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: false, body: null, text: async () => "boom" }),
    );

    const iterator = streamChat("model", [], new AbortController().signal);
    await expect(iterator.next()).rejects.toThrow("boom");
  });

  it("throws when a streamed part carries an error", async () => {
    const lines = [JSON.stringify({ error: "model not found" })];
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(makeStreamResponse(lines)));

    const iterator = streamChat("model", [], new AbortController().signal);
    await expect(iterator.next()).rejects.toThrow("model not found");
  });
});
