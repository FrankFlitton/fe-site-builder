# Structured generation & section streaming

← [Back to overview](./README.md)

![Structured generation sequence diagram](../diagrams/structured-generation-sequence.jpg)

The original, default path: the LLM never emits HTML, it picks sections from a fixed registry and streams filled-in content for them. This whole flow is client-only aside from one same-origin proxy hop — no separate server process, no SQLite, no revisions.

## The stream, hop by hop

`runGeneration` builds the prompt from chat history, current theme/sections, and the brand capsule, then calls `streamChat`, which `POST`s to `/api/chat` — same-origin, so the browser never needs a provider key. That request lands in **Vite dev-server middleware**
(`server/ollama-proxy.ts`), the only place `OLLAMA_CLOUD_KEY` is read, which forwards to Ollama Cloud and re-streams the response back as NDJSON lines, one per chunk.

On the client, each NDJSON line becomes a `content` or `reasoning` chunk (a reasoning-capable model streams both concurrently).
`parseSectionStream.extractNextStreamItem` is the piece worth pausing on: it's a string/escape-aware brace-depth scanner that peels the next *complete* top-level JSON object off the buffer the instant it closes. It doesn't wait for the whole streamed array to finish. That's what lets a section render the moment the model finishes describing it, rather than waiting for the entire response.

## Applying a parsed item

Each extracted item is validated (`isStreamItem`) before it's trusted, then applied by type: a `section` is pushed as new or replaced in place by id (footer always stays last); a `theme` patch merges into the site theme; a `brand` item only **fills currently-undefined** profile fields, never overwrites something the user already set; a `message` item ends the attempt. A successfully applied section also flashes a change-highlight in the shadow-root preview, which re-renders reactively off the same client state — no network hop for rendering, unlike the agentic path's iframe.

## The correctness property worth calling out explicitly

Every retry **re-seeds `sections` from the live current page**, never from empty, and a section is only ever pushed or replaced by id as it streams, never deleted. A failed or partial attempt keeps whatever it already applied instead of losing it. This isn't a hypothetical concern: a "reset state, then replay the stream" version of this logic was a real, shipped data-loss bug (a failed retry could wipe sections a prior successful attempt had already placed). The current retry loop is additive specifically to make that class of bug structurally impossible, not just less likely — see `runGeneration.ts`'s docstring and its test file for the regression this guards against.
