import { describe, expect, it } from "vitest";
import { errorMessageFromResponseText, extractErrorMessage, parseErrorResponse } from "./http";

describe("extractErrorMessage", () => {
  it("reads a string error field from a JSON payload", () => {
    expect(extractErrorMessage({ error: "boom" })).toBe("boom");
  });

  it("returns undefined for a payload without a string error field", () => {
    expect(extractErrorMessage({ error: 42 })).toBeUndefined();
    expect(extractErrorMessage(null)).toBeUndefined();
    expect(extractErrorMessage("not an object")).toBeUndefined();
  });
});

describe("parseErrorResponse", () => {
  it("reads the error field from a JSON error body", async () => {
    const response = { json: async () => ({ error: "not found" }), statusText: "Not Found", status: 404 } as unknown as Response;
    await expect(parseErrorResponse(response)).resolves.toBe("not found");
  });

  it("falls back to statusText when the body isn't a JSON {error} shape", async () => {
    const response = { json: async () => { throw new Error("not json"); }, statusText: "Internal Server Error", status: 500 } as unknown as Response;
    await expect(parseErrorResponse(response)).resolves.toBe("Internal Server Error");
  });
});

describe("errorMessageFromResponseText", () => {
  it("extracts the error field from JSON text", () => {
    expect(errorMessageFromResponseText(JSON.stringify({ error: "OLLAMA_CLOUD_KEY is not set" }))).toBe("OLLAMA_CLOUD_KEY is not set");
  });

  it("falls back to the raw text when it isn't JSON", () => {
    expect(errorMessageFromResponseText("boom")).toBe("boom");
  });
});
