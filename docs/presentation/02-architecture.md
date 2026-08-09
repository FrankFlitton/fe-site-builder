# System architecture

← [Back to overview](./README.md)

![Layered architecture diagram](../diagrams/layered-architecture.jpg)

Six layers, spanning three deployment boundaries: the browser (`apps/site-builder`), the API process (`apps/api`), and the isolated
preview origin (`apps/preview-host`). Thick numbered arrows are the agentic generation procedure in order; thin dashed arrows are side effects and the alternate manual-edit path — see [the icon/arrow legend](./README.md#how-to-read-the-diagrams) if you haven't already.

## The procedure, step by step

1. **User** types a prompt and clicks send in the **Editor** (`RuntimeProvider.tsx`).
2. Editor calls `apps/api` — `POST /api/chats` then `POST .../generate`, which opens an SSE stream for the rest of the turn.
3. The route hands off to the **Agent Surface** (`packages/agentic-engine`) as an in-process call — same process, no network hop.
4. Agent Surface calls the **Claude Agent SDK**'s `query()` against a staged copy of the project.
5. On success, `AgenticProjectService.promoteStaging()` atomically renames the staged files into the **Revisioned Project Files** store.
6. `storage.promoteRevision()` writes the new revision row into the **Database** under optimistic concurrency — a stale write is
   rejected, not silently overwritten.
7. The promoted files are served back to the **agentic Editor Preview** iframe via `apps/api`'s `servePreview` and the `apps/preview-host` proxy — the loop closes back in the browser.

## What's happening alongside it (the dashed edges)

- **State reads drive both preview panes** independently of the procedure above — Zustand state changes re-render whichever preview is active, including a live "draft" view of the agentic preview while staging is still in progress (before step 7 ever completes).
- **Business context has a client mirror and a server-canonical copy.** The editor writes to `brandStore.ts` locally; that's pushed to the server via `PUT /api/business-context` as a prerequisite *before* step 2, and the Agent Surface reads the server's copy fresh at generation time rather than trusting whatever the client last sent.
- **The injected preview runtime and the parent editor talk over postMessage`**, independent of the SSE stream — selection, drag/drop, inline editing.
- **Manual edits are a separate, shorter path**: an edit made directly in the preview posts to `apps/api`'s commands route, which calls the same Agent Surface (`editorCommands.ts`) but skips the Claude Agent SDK entirely — a deterministic transform, not a model call.

## One thing this diagram corrects that's easy to get wrong

The database and the actual site files are **two different storage layers**, not one. `packages/storage`'s SQLite only holds metadata
(`chats`, `agentic_revisions`, `business_context` rows) — the revisioned HTML/CSS/`manifest.json` files live in a separate on-disk tree (`chat-projects/<chatId>/revisions/<n>/`), written and promoted via `fs.rename`, not a database write. An earlier draft of this diagram conflated them into a single "Storage/DB" node; splitting them is more than a diagram detail — the promotion of a revision is genuinely a two-step operation (atomic file rename, then a database transaction),
which is exactly what the [agentic generation flow](./03-agentic-generation-flow.md) walks through next.
