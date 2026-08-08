/**
 * Reads a byte stream, decodes it, and yields complete `delimiter`-separated
 * frames as they arrive — the read/decode/buffer/split shape shared by the
 * agentic SSE stream (`api/client.ts`, `\n\n`-delimited) and the Ollama
 * NDJSON stream (`llm/client.ts`, `\n`-delimited). A final frame without a
 * trailing delimiter is still yielded once the stream ends, so a provider
 * that omits the last delimiter doesn't lose its last chunk.
 *
 * Reader lifecycle (cancel/releaseLock) is the caller's responsibility —
 * the two call sites need different cleanup on early exit, so it isn't
 * baked in here.
 */
export async function* readDelimitedFrames(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  delimiter: string,
): AsyncGenerator<string> {
  const decoder = new TextDecoder();
  let buffer = "";
  while (true) {
    const { done, value } = await reader.read();
    buffer += decoder.decode(value, { stream: !done });
    let boundary: number;
    while ((boundary = buffer.indexOf(delimiter)) >= 0) {
      yield buffer.slice(0, boundary);
      buffer = buffer.slice(boundary + delimiter.length);
    }
    if (done) {
      if (buffer.trim()) yield buffer;
      return;
    }
  }
}
