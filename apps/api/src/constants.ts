// Bounded same-session retries when the agent's final output fails static
// validation (see routes/agentic.ts's generate handler) — a safety net
// behind the agent's own self-check, not the primary defense against it.
export const AGENTIC_VALIDATION_RETRY_ATTEMPTS = 2;

export const MIME_TYPES: Record<string, string> = {
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
};

/**
 * Matches `apps/preview-host/src/server.ts`'s own `revisionHost` regex,
 * which independently re-derives `{chatId, revision}` gating for the same
 * `<chat-id>--<revision-or-draft>.portico.localhost` host shape. They must
 * stay in sync — see Workstream 1 of the code-quality refactor plan for the
 * duplication this was already caught drifting from (the compiled,
 * since-removed `preview-host/src/server.js`).
 */
export const REVISION_HOST_PATTERN = /^([0-9a-f-]+)--(draft|[1-9]\d*)\.portico\.localhost$/;
