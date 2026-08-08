import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanupOnboardingAnswer, streamChat } from "./client";

function makeStreamResponse(lines: string[], trailingNewline = true) {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      lines.forEach((line, index) => {
        const isLastLine = index === lines.length - 1;
        controller.enqueue(encoder.encode(line + (!isLastLine || trailingNewline ? "\n" : "")));
      });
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
      expect(chunk.type).toBe("content");
      chunks.push(chunk.text);
    }

    expect(chunks.join("")).toBe("Hello");
  });

  it("requests reasoning from the proxy", async () => {
    const fetchMock = vi.fn().mockResolvedValue(makeStreamResponse([JSON.stringify({ done: true })]));
    vi.stubGlobal("fetch", fetchMock);

    for await (const _chunk of streamChat("model", [{ role: "user", content: "hi" }], new AbortController().signal)) {
      // drain
    }

    const [, init] = fetchMock.mock.calls[0]!;
    expect(JSON.parse(init.body as string)).toMatchObject({ think: true });
  });

  it("yields reasoning chunks separately from content chunks", async () => {
    const lines = [
      JSON.stringify({ message: { thinking: "Let me think" } }),
      JSON.stringify({ message: { thinking: "...", content: "He" } }),
      JSON.stringify({ message: { content: "llo" } }),
      JSON.stringify({ done: true }),
    ];
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(makeStreamResponse(lines)));

    const chunks: Array<{ type: string; text: string }> = [];
    for await (const chunk of streamChat("gpt-oss:120b-cloud", [], new AbortController().signal)) {
      chunks.push(chunk);
    }

    expect(chunks).toEqual([
      { type: "reasoning", text: "Let me think" },
      { type: "reasoning", text: "..." },
      { type: "content", text: "He" },
      { type: "content", text: "llo" },
    ]);
  });

  it("throws when the response is not ok", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: false, body: null, text: async () => "boom" }),
    );

    const iterator = streamChat("model", [], new AbortController().signal);
    await expect(iterator.next()).rejects.toThrow("boom");
  });

  it("extracts a clean message from a JSON error response body", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        body: null,
        text: async () => JSON.stringify({ error: "OLLAMA_CLOUD_KEY is not set" }),
      }),
    );

    const iterator = streamChat("model", [], new AbortController().signal);
    await expect(iterator.next()).rejects.toThrow("OLLAMA_CLOUD_KEY is not set");
  });

  it("throws when a streamed part carries an error", async () => {
    const lines = [JSON.stringify({ error: "model not found" })];
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(makeStreamResponse(lines)));

    const iterator = streamChat("model", [], new AbortController().signal);
    await expect(iterator.next()).rejects.toThrow("model not found");
  });

  it("accepts a valid final frame without a trailing newline", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(makeStreamResponse([
        JSON.stringify({ message: { content: "Complete" } }),
      ], false)),
    );

    const chunks: string[] = [];
    for await (const chunk of streamChat("model", [], new AbortController().signal)) chunks.push(chunk.text);

    expect(chunks).toEqual(["Complete"]);
  });

  it("reports malformed streamed frames as transport errors", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(makeStreamResponse(["not-json"])));

    const iterator = streamChat("model", [], new AbortController().signal);
    await expect(iterator.next()).rejects.toThrow("invalid JSON frame");
  });
});

describe("cleanupOnboardingAnswer", () => {
  it("returns a validated normalized value from the dedicated endpoint", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ field: "industryVerticals", value: ["coffee", "hospitality"] }),
    }));

    await expect(cleanupOnboardingAnswer("model", "industryVerticals", "coffee and hospitality", {}))
      .resolves.toEqual({ value: ["coffee", "hospitality"], suggestions: undefined });
    expect(fetch).toHaveBeenCalledWith("/api/onboarding-cleanup", expect.objectContaining({ method: "POST" }));
  });

  it("rejects a cleanup response that does not match the active field", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ field: "voice", value: "warm" }),
    }));

    await expect(cleanupOnboardingAnswer("model", "name", "Fresh Roast", {})).rejects.toThrow("did not match");
  });

  it("keeps only validated optional suggestions for later onboarding fields", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        field: "name",
        value: "Fresh Roast",
        suggestions: { industryVerticals: ["coffee", "hospitality"], voice: "warm" },
      }),
    }));

    await expect(cleanupOnboardingAnswer("model", "name", "Fresh Roast", {})).resolves.toEqual({
      value: "Fresh Roast",
      suggestions: { industryVerticals: ["coffee", "hospitality"], voice: "warm" },
    });
  });
});
