import { describe, expect, it } from "vitest";
import { readDelimitedFrames } from "./stream";

function readerFor(chunks: string[]): ReadableStreamDefaultReader<Uint8Array> {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
      controller.close();
    },
  });
  return stream.getReader();
}

async function collect(reader: ReadableStreamDefaultReader<Uint8Array>, delimiter: string): Promise<string[]> {
  const frames: string[] = [];
  for await (const frame of readDelimitedFrames(reader, delimiter)) frames.push(frame);
  return frames;
}

describe("readDelimitedFrames", () => {
  it("splits frames spanning multiple chunks", async () => {
    const frames = await collect(readerFor(["one\ntw", "o\nthree"]), "\n");
    expect(frames).toEqual(["one", "two", "three"]);
  });

  it("yields a trailing frame with no closing delimiter", async () => {
    const frames = await collect(readerFor(["only"]), "\n");
    expect(frames).toEqual(["only"]);
  });

  it("supports multi-character delimiters", async () => {
    const frames = await collect(readerFor(["a\n\nb\n\nc"]), "\n\n");
    expect(frames).toEqual(["a", "b", "c"]);
  });

  it("drops a whitespace-only trailing remainder with no closing delimiter", async () => {
    const frames = await collect(readerFor(["a\n   "]), "\n");
    expect(frames).toEqual(["a"]);
  });
});
