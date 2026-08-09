# Agentic generation & draft streaming

← [Back to overview](./README.md)

![Agentic generation sequence diagram](../diagrams/agentic-generation-sequence.jpg)

One chat turn on the agentic path, from click to promoted revision. This is the sequence behind step 2 onward in the [architecture diagram](./02-architecture.md).

## Setup, before any model call

The editor creates the chat if needed, pushes the current business context to the server (`PUT /api/business-context`), then opens the generate request as an SSE stream. The API immediately does two things before touching the model: `AgenticProjectService.createStaging()` copies the active revision into a fresh per-turn staging directory, and `storage.getBusinessContext()` reads the *server's* copy fresh — not whatever the client's SSE request claims — so a stale or tampered client value can't skew generation.

## The streamed part

Inside the outer **validation-retry loop** (same Claude session via `resume`, so a retry isn't a cold restart), `ClaudeAgentRunner.run()`
calls the SDK's `query()` and yields `status`/`reasoning`/`tool` events as the model works. Each one becomes an SSE frame back to the client, which does two things with it: appends it to the visible activity feed, and — on a `Write`/`Edit` tool event specifically — bumps `agenticDraftStore`, which forces the draft iframe to refetch straight off the staging directory on disk. **The draft preview is not fed by the SSE stream itself** — it's a side effect of the tool events triggering a live re-fetch of whatever the agent has written so far. That's why the preview updates roughly per file write, not per generated token.

## Validation and promotion

When the model reports it's done, `promoteStaging()` validates the whole staged project as a unit before anything is promoted. Two branches:

- **Fails, attempts remain**: the API sends an SSE status update ("That didn't pass validation — fixing it…") and re-invokes the runner with the validator's feedback appended to the prompt — same staging directory, same session, bounded number of attempts.
- **Validated**: builder IDs get injected, changed elements get diffed against the previous revision, the staged directory is atomically
  renamed into place, and `storage.promoteRevision()` writes the new revision row under optimistic concurrency (`RevisionConflictError` on a stale `expectedRevision` — a second concurrent promotion can't silently clobber this one).

## The handoff back to the browser

The final SSE frame carries the full promoted `AgenticRevision`. The client merges it into state and — only then — flips `AgenticPreview` from the draft-staging iframe to the real versioned-revision iframe, now served through `apps/preview-host`'s isolated origin instead of the staging path. A trailing `GET /api/chats/:id` is a belt-and-suspenders reconcile, not load-bearing.

## Abort path

A client disconnect ties to the same `AbortController` fed into the SDK call. The API discards the staging directory and best-effort sends an SSE error frame (the socket may already be gone by then) — an aborted turn never leaves a half-written revision behind, because nothing was promoted yet.
