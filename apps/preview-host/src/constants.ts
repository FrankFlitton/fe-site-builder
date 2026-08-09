export const DEFAULT_PREVIEW_HOST_PORT = 8788;
export const DEFAULT_PREVIEW_API_ORIGIN = "http://app.portico.localhost:8787";

/**
 * Matches `apps/api/src/constants.ts`'s own `REVISION_HOST_PATTERN`, which
 * independently re-derives `{chatId, revision}` for the same
 * `<chat-id>--<revision-or-draft>.portico.localhost` host shape (this one
 * only needs a boolean gate, not the parsed parts). They must stay in sync
 * — see Workstream 1 of the code-quality refactor plan for the duplication
 * this was already caught drifting from (the compiled, since-removed
 * `preview-host/src/server.js`).
 */
export const REVISION_HOST_PATTERN = /^[0-9a-f-]+--(draft|[1-9]\d*)\.portico\.localhost(?::\d+)?$/i;
