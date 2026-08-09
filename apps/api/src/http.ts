import type { IncomingMessage, ServerResponse } from "node:http";

export function json(response: ServerResponse, status: number, value: unknown): void {
  response.writeHead(status, { "content-type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(value));
}

export async function readJsonBody(request: IncomingMessage): Promise<unknown> {
  let raw = "";
  for await (const chunk of request) raw += String(chunk);
  if (!raw) return {};
  try { return JSON.parse(raw); } catch { throw new Error("Request body must be JSON."); }
}

export function record(value: unknown): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null ? value as Record<string, unknown> : undefined;
}

/** Reflects the builder origin, or any localhost/*.localhost dev origin, so a locally-run Vite dev server on a different port or portico.localhost subdomain still works. */
export function resolveAllowedOrigin(requestOrigin: string | undefined, builderOrigin: string): string {
  return requestOrigin === builderOrigin || /^http:\/\/[a-z0-9-]+(\.[a-z0-9-]+)*\.localhost:\d+$|^http:\/\/localhost:\d+$/i.test(requestOrigin ?? "")
    ? requestOrigin ?? builderOrigin
    : builderOrigin;
}

export function applyCorsHeaders(response: ServerResponse, requestOrigin: string | undefined, builderOrigin: string): void {
  response.setHeader("access-control-allow-origin", resolveAllowedOrigin(requestOrigin, builderOrigin));
  response.setHeader("access-control-allow-methods", "GET, POST, PUT, OPTIONS");
  response.setHeader("access-control-allow-headers", "content-type");
}
