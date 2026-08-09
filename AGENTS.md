# AGENTS.md

Instructions for any coding agent (Claude Code, Codex, or otherwise) working
in this repository. `CLAUDE.md` imports this file directly — keep this one
authoritative and don't fork the content.

## What this is

A conversational website builder: the user describes a site in a chat
interface and an LLM builds it, rendering live in a sandboxed preview.
Originally a take-home assignment (see `docs/initial research/`); the brief
and the resulting design decisions are worth reading before making
architectural changes — `docs/agentic-landing-page-builder-technical-design.md`,
`docs/select-mode-and-quick-edit-design.md`, and the ADRs in `docs/adr/`
in particular.

There are now **two generation paths** for a chat (see
`docs/adr/0002-dual-generation-architecture.md`):

- **Structured** (default): the LLM never emits HTML. It picks sections from
  a fixed registry and fills in content fields, streamed client-side against
  Ollama Cloud. This is the original take-home path.
- **Agentic**: for requests needing multiple pages or agent-authored layout.
  A server-only Claude Agent SDK adapter edits a staged copy of a static
  project (ordinary HTML/CSS, no scripts), which is validated and atomically
  promoted to a new immutable revision, then served from an isolated
  per-revision origin.

A chat may hold both artifacts; neither is implicitly converted into the
other. Structured-path decisions below still apply where they overlap;
agentic-path-specific decisions are called out separately.

## Workspace layout

npm workspaces, three apps and four packages:

- `apps/site-builder` — the Vite + React 19 + TypeScript app (the chat UI,
  structured-document renderer, and select-mode/quick-edit overlay), plus a
  small `server/` directory of Vite dev-server middleware (the Ollama proxy
  and stock-photo search for the structured path — see below).
- `apps/api` — the plain Node HTTP boundary for the **agentic** path only.
  Owns SQLite persistence, revisioned static projects, the Claude Agent
  SDK adapter, and serving promoted revisions. Never runs in the browser.
  See `apps/api/README.md`.
- `apps/preview-host` — local-only reverse proxy giving every promoted
  agentic revision an isolated origin at
  `http://<chat-id>--<revision>.portico.localhost:8788/`, forwarding to `apps/api`.
  See `apps/preview-host/README.md`.
- `packages/schema` — framework-agnostic types + pure logic shared by both
  paths: the `SiteDocument`/`SectionNode`/`SiteTheme` shapes, the section
  variant registry, brand profile types, theme/palette derivation
  (`colord`), and runtime validation guards for untrusted (LLM) input. No
  React, no DOM.
- `packages/agentic-engine` — server-only implementation of the agentic
  path: stages a project copy, runs the constrained Claude Agent SDK against
  only that directory, validates the result, and atomically promotes a new
  revision. See `packages/agentic-engine/README.md` for the tool/safety
  model.
- `packages/preview-runtime` — the *only* executable code injected into
  agent-authored static previews (theme tokens, selection, drag/reorder,
  inline rich-text editing, postMessage validation). Browser-safe,
  Node-free; `apps/api` serializes it into each response under a
  nonce-bearing CSP. Treat every parent/iframe message as untrusted until
  validated. See `packages/preview-runtime/README.md`.
- `packages/storage` — server-only SQLite persistence for chats, canonical
  business context, and agentic revision metadata; enforces optimistic
  revision promotion (`RevisionConflictError` on stale writes). See
  `packages/storage/README.md`.

All packages are referenced by workspace name (e.g. `@fe-site-builder/schema`),
resolved directly to source — no build step for `packages/*`
(`moduleResolution: "bundler"` + `main`/`types` pointing at `src/index.ts`).

## Core architectural decisions (don't casually violate these)

Structured path:

- **The LLM never emits HTML.** It picks sections from a fixed registry
  (`packages/schema/src/registry.ts`) and fills in content fields. This is
  what keeps generated pages visually coherent and edits precise — see
  the technical design doc for the full reasoning. If you're tempted to
  let the model emit arbitrary markup/CSS, that's a real conversation to
  have with the user first, not a quiet addition.
- **Colors are semantic, not raw hex, in the LLM's vocabulary.** The model
  reasons in theme families/tokens (`SiteTheme`); raw hex only enters via
  the user-controlled brand palette, resolved by the renderer.
- **The preview is sandboxed in a real shadow root** (`ShadowRoot.tsx`),
  not just scoped CSS. Don't add anything that assumes the preview shares
  a stylesheet or document with the builder chrome.
- **Streaming contract**: the model streams a JSON array where each
  element is `{type:"section"|"brand"|"message", ...}` — see
  `src/llm/systemPrompt.ts` (the contract description) and
  `src/llm/parseSectionStream.ts` (the incremental, string/escape-aware
  parser that lets a section render the moment it finishes streaming,
  without waiting for the whole array to close).
- **Generation is retried and additive, never destructively wholesale.**
  `src/chat/runGeneration.ts` seeds each attempt from the *live current
  page* and only pushes/replaces sections by id as they stream — a failed
  or retried attempt can update sections it reached, it can never delete
  ones it didn't. This was a real, shipped bug once (see its file
  docstring and test file) — don't reintroduce a "reset then replay"
  pattern here without re-deriving why that's unsafe.
- **The provider API key never reaches the browser.** `server/*.ts` are
  Vite dev-server middleware, holding `OLLAMA_CLOUD_KEY`/`PEXELS_API_KEY`
  server-side and proxying `/api/chat`. The client only ever talks to
  same-origin `/api/*` routes.
- **Untrusted (LLM) output gets validated before it's trusted as a type.**
  `packages/schema/src/validate.ts` are runtime guards, not just TS types —
  TS types alone don't protect you from a model hallucinating a field.
  When a sub-field is genuinely best-effort (e.g. stock-photo attribution),
  validate it loosely and make the *renderer* defensive, rather than
  rejecting an otherwise-good response over one cosmetic field — see the
  `credit` handling in `validate.ts` / `sections.tsx` for the pattern and
  why (a strict rejection there once nuked entire valid generations).

Agentic path:

- **Generated pages may not contain scripts, and the only executable code in
  a preview is `packages/preview-runtime`.** The agent writes ordinary
  static HTML/CSS; `apps/api` serializes the preview runtime into each
  response under a nonce-bearing CSP. Don't add a code path that lets
  agent-authored `<script>` tags survive validation.
- **The Claude Agent SDK is constrained to a staging directory with a
  minimal tool set** (`Read`/`Write`/`Edit`/`Glob`/`Grep` only — no shell,
  no general web access, no subagents). See
  `packages/agentic-engine/README.md` for the current allow-list before
  widening it; that's a deliberate safety boundary, not an oversight.
- **Promotion is atomic and revisioned, never an in-place mutation.** A
  staged project is validated as a whole and promoted to a new immutable
  revision; `packages/storage` enforces optimistic concurrency
  (`RevisionConflictError`) so a stale write can't clobber a newer
  revision.
- **`data-builder-id` is builder infrastructure, not part of the model
  contract.** Per `docs/adr/0003-builder-owned-element-identities.md`, the
  agentic engine decorates eligible elements with opaque IDs after
  promotion-time validation, preserving existing valid ones. Don't prompt
  the model to author or preserve these IDs itself, and don't use
  filename+XPath as a cross-rewrite identity key — it isn't stable across
  sibling insertion or drag/drop.

## Running things

Always from the repo root (npm workspaces):

```bash
npm install
npm run dev          # scripts/dev.mjs: Vite app (portico.localhost:5173), API (app.portico.localhost:8787), preview host (<chat-id>--<revision>.portico.localhost:8788)
npm test              # vitest across every workspace package (root vitest.config.ts uses `projects`)
npm run typecheck     # tsc -b --noEmit in every workspace package
npm run build          # production build (site-builder, api, preview-host)
```

Don't `cd` into a workspace member and run `npm install` there — installing
from root keeps the lockfile and hoisting correct across all `apps/*` and
`packages/*`.

## Environment variables

Create a single `.env` file at the **repo root** (not inside any workspace
member) — `vite.config.ts` and `apps/api` both load it via `loadEnv`/`dotenv`
pointed explicitly at the repo root.

| Variable | Required | Purpose |
| --- | --- | --- |
| `OLLAMA_CLOUD_KEY` | Yes | Ollama Cloud API key (ollama.com/settings/keys), used by the structured path. Without it, `/api/chat` returns a 500 with a clear message — nothing else about structured generation works. |
| `PEXELS_API_KEY` | No | Enables real stock-photo search for both paths (structured-path hero/gallery images via `apps/site-builder/server`, and the agentic engine's in-process Pexels MCP tool). Without it, generation proceeds normally with placeholders. |
| `ANTHROPIC_API_KEY` | No | Enables agentic static-project generation in `apps/api`/`packages/agentic-engine`. Read only by the API process; without it, the structured path remains fully available and agentic mode reports generation as unavailable. |
| `CLAUDE_AGENT_MODEL` | No | Optional Claude Code model alias or ID for agentic generation; defaults to `haiku`. |
| `API_PORT` | No | Port for `apps/api`; defaults to `8787`. |
| `SITE_BUILDER_DATA_DIR` | No | Overrides where `apps/api` stores SQLite + revisioned static projects (default: repo-root `data/`, gitignored). |
| `BUILDER_ORIGIN` | No | Origin `apps/api` treats as the trusted builder frontend; defaults to `http://portico.localhost:5173`. |
| `PREVIEW_HOST_PORT` | No | Port for `apps/preview-host`; defaults to `8788`. |
| `PREVIEW_API_ORIGIN` | No | Upstream API origin `apps/preview-host` proxies to; defaults to `http://app.portico.localhost:8787`. |
| `VITE_PREVIEW_ORIGIN` | No | Client-side origin the site-builder app points at for revision previews; keep aligned with `PREVIEW_HOST_PORT`. |

Never commit `.env` — it's gitignored. Never put provider secrets
(`OLLAMA_CLOUD_KEY`, `PEXELS_API_KEY`, `ANTHROPIC_API_KEY`) in `VITE_`-prefixed
vars; those get inlined into the client bundle. They're read server-side
only — inside Vite dev-server middleware (`apps/site-builder/server/*.ts`)
for the structured path, and inside `apps/api`/`packages/agentic-engine` for
the agentic path.

## Testing conventions

- Vitest, run from the repo root so the `projects` config in the root
  `vitest.config.ts` picks up every package. Running `vitest` from inside
  a package directory directly will fail to find projects — use the root
  script or `npx vitest run <path>` from root instead.
- jsdom has no real layout engine and no canvas — code that depends on
  either (`ResizeObserver`, `getBoundingClientRect`, `<canvas>`) needs a
  polyfill/mock in `src/test/setup.ts` or a defensive runtime check, not
  an assumption it'll just work in tests.
- For anything involving a real LLM (structured-path prompt/streaming
  changes, or agentic-path Claude Agent SDK/prompt changes), verify live
  against the real model via the `dev-browser` skill in addition to unit
  tests — this repo's history has multiple bugs that only a live run
  surfaced (malformed model output, a genuine data-loss bug in the retry
  path). Don't consider LLM-adjacent changes done on unit tests alone.
- `apps/api`, `packages/agentic-engine`, `packages/preview-runtime`, and
  `packages/storage` each have their own vitest suite (`npm test -w
  @fe-site-builder/<name>`), still discovered by the root `projects`
  config — no jsdom involved for the server-only packages.
- Pure logic (parsers, validators, palette/color math, retry semantics)
  should be extracted into standalone functions and unit-tested directly,
  not only exercised indirectly through a React component — see
  `runGeneration.ts` for why: that's exactly the kind of async-plus-retry
  logic where subtle bugs hide, and it wasn't testable until extracted
  out of the component that originally contained it.
- **Prefer `data-testid` over DOM-structure selectors when writing or
  updating component tests**, wherever a stable id can reasonably be added
  to the component. A CSS class, tag name, or DOM-position selector breaks
  on a styling or markup change that has nothing to do with the behavior
  under test; a `data-testid` only breaks when the element it names is
  actually gone. Text-content selectors (`getByText`) are fine for content
  that's part of the contract being tested (an error message, a label) but
  are the wrong tool for locating structural/layout elements, and are
  outright fragile against anything LLM-generated or otherwise
  non-deterministic (generated section copy, agent-authored HTML) — don't
  assert on exact generated text there; assert on structure/ids/counts
  instead.

## Code quality conventions

Established by a repo-wide code-quality pass (see `git log --grep=encapsulation`);
apply the same shape when a file or duplication problem looks like this again,
rather than re-deriving an approach from scratch.

- **When a file accumulates unrelated concerns, split it into sibling
  modules, not a bigger file.** A route handler that's grown a validator, a
  DOM-decoration algorithm, and an MCP tool adapter side by side is the
  signal — not a line-count threshold. See `apps/api/src/{http,preview,constants}.ts`
  + `routes/*.ts`, `packages/agentic-engine/src/{pexels,validator,claudeAgentRunner,
  systemPrompt,builderIds,editorCommands,agenticProjectService}.ts`, and
  `apps/site-builder/src/components/assistant-ui/thread/` (split from a single
  1019-line `thread.tsx`) for the pattern: one file per concern, a thin
  `index.ts`/entry file that composes them and re-exports the public surface,
  so external imports (e.g. `@/components/assistant-ui/thread`) don't change.
- **Constants get their own `constants.ts` per service/package** — magic
  regexes, MIME tables, retry counts, port/origin defaults, tool allow-lists.
  Keep large text blobs (an LLM system prompt) in their own file instead
  (e.g. `packages/agentic-engine/src/systemPrompt.ts`) rather than crowding
  `constants.ts` with a paragraph of prose.
- **Extract pure helpers out of components/handlers into `lib/` (or a
  package-local equivalent) so they're unit-testable in isolation** — this is
  the same reasoning as `runGeneration.ts` in Testing conventions below, just
  applied proactively instead of after a bug. See `apps/site-builder/src/lib/
  {stream,http,format,image}.ts` and `apps/site-builder/src/chat/
  {agenticActivity,convertMessage,marketingBrief}.ts`, each pulled out of a
  component that used to define them inline, each now with its own test file.
- **Dedup logic that's genuinely shared by importing it from one place —
  packages/schema for anything both structured- and agentic-path code needs
  — rather than copy-pasting.** But don't force an import where a real
  constraint blocks it: `packages/preview-runtime`'s `installPreviewRuntime`
  is serialized via `.toString()` (see its docstring) and must stay
  self-contained, so its builder-ID hash is a deliberate inline duplicate of
  `packages/schema/src/builderIds.ts`, guarded by a parity test in both
  packages instead of silently drifting. For duplication *across* independent
  server processes with no natural shared package between them (`apps/api`,
  `apps/site-builder/server`, `apps/preview-host` all reimplement small
  `http` boilerplate), keep one copy per service with consistent naming
  rather than introducing a shared package for a handful of lines — see
  Workstream 1 of the refactor for the specific call.

## Working in this repo specifically

This codebase is being actively developed by multiple agents/sessions
concurrently, sometimes in the same files you're about to edit. Before a
large rewrite of a file you haven't just read, **re-read it** — don't trust
your memory of its contents from earlier in a long session. If you're mid-
edit on something and suspect another session is touching the same files,
say so and ask before proceeding with something large; silently clobbering
concurrent work is worse than a brief pause to confirm.
