/** Shared shape of this app's proxy/API error bodies: `{"error": "..."}`. */
function extractErrorMessage(payload: unknown): string | undefined {
  return typeof payload === "object" && payload !== null && typeof (payload as { error?: unknown }).error === "string"
    ? (payload as { error: string }).error
    : undefined;
}

/** Reads a failed response's JSON `{error}` body, falling back to its status when the body isn't one. */
export async function parseErrorResponse(response: Response): Promise<string> {
  const payload = await response.json().catch(() => null);
  return extractErrorMessage(payload) ?? response.statusText ?? `Request failed with status ${response.status}`;
}

/**
 * Same `{error}` extraction as `parseErrorResponse`, for a body already read
 * as text. A proxy's error responses are `{"error": "..."}` JSON bodies;
 * surface the human-readable message rather than the raw JSON text, since
 * this renders directly in the chat's error UI (see ErrorPrimitive usage in
 * components/assistant-ui/thread.tsx) and needs to read cleanly, not as
 * `{"error":"..."}`.
 */
export function errorMessageFromResponseText(text: string): string {
  try {
    return extractErrorMessage(JSON.parse(text)) ?? text;
  } catch {
    return text;
  }
}

export { extractErrorMessage };
