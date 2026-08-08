# AGENTS.md

Instructions for any coding agent (Claude Code, Codex, or otherwise) working
in this repository. `CLAUDE.md` imports this file directly — keep this one
authoritative and don't fork the content.

## What this is

A frontend-only, conversational website builder: the user describes a site
in a chat interface, an LLM builds it as a structured document (not raw
HTML), and it renders live in a sandboxed preview. Originally a take-home
assignment (see `docs/initial research/`); the brief and the resulting
design decisions are worth reading before making architectural changes —
`docs/agentic-landing-page-builder-technical-design.md` and
`docs/select-mode-and-quick-edit-design.md` in particular.

## Workspace layout

npm workspaces, two packages:

- `packages/schema` — framework-agnostic types + pure logic: the
  `SiteDocument`/`SectionNode`/`SiteTheme` shapes, the section variant
  registry, brand profile types, theme/palette derivation (`colord`), and
  runtime validation guards for untrusted (LLM) input. No React, no DOM.
- `apps/site-builder` — the Vite + React 19 + TypeScript app, plus a small
  `server/` directory of Vite dev-server middleware (the LLM proxy and
  stock-photo search — see below).

Both are referenced from the app via `@fe-site-builder/schema`, resolved
directly to source (no build step for the package — `moduleResolution:
"bundler"` + `main`/`types` pointing at `src/index.ts`).

## Core architectural decisions (don't casually violate these)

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

## Running things

Always from the repo root (npm workspaces):

```bash
npm install
npm run dev          # starts the Vite app, API, and local revision-preview host
npm test              # vitest across every workspace package (root vitest.config.ts uses `projects`)
npm run typecheck     # tsc -b --noEmit in every workspace package
npm run build          # production build
```

Don't `cd` into `apps/site-builder` and run `npm install` there — it's a
workspace member, not an independent package; installing from root keeps
the lockfile and hoisting correct.

## Environment variables

Create a single `.env` file at the **repo root** (not inside
`apps/site-builder`) — `vite.config.ts` loads it via `loadEnv` pointed
explicitly at the repo root since that's not Vite's default lookup
location for a workspace member.

| Variable | Required | Purpose |
| --- | --- | --- |
| `OLLAMA_CLOUD_KEY` | Yes | Ollama Cloud API key (ollama.com/settings/keys). Without it, `/api/chat` returns a 500 with a clear message — nothing else in the app works. |
| `PEXELS_API_KEY` | No | Enables the model's stock-photo search tool for hero/gallery images. Without it, generation proceeds normally, just without real photos (the model falls back to placeholders). |
| `ANTHROPIC_API_KEY` | No | Enables agentic static-project generation in `apps/api`. It is read only by the API process; without it, the structured path remains available. |
| `CLAUDE_AGENT_MODEL` | No | Optional Claude Code model alias or ID for agentic generation; defaults to `haiku`. |

Never commit `.env` — it's gitignored. Never put secrets in `VITE_`-prefixed
vars; those get inlined into the client bundle. These two are read
server-side only, inside Vite dev-server middleware (`server/*.ts`).

## Testing conventions

- Vitest, run from the repo root so the `projects` config in the root
  `vitest.config.ts` picks up every package. Running `vitest` from inside
  a package directory directly will fail to find projects — use the root
  script or `npx vitest run <path>` from root instead.
- jsdom has no real layout engine and no canvas — code that depends on
  either (`ResizeObserver`, `getBoundingClientRect`, `<canvas>`) needs a
  polyfill/mock in `src/test/setup.ts` or a defensive runtime check, not
  an assumption it'll just work in tests.
- For anything involving the real LLM (prompt changes, streaming/parsing
  logic, generation UX), verify live against the real model via the
  `dev-browser` skill in addition to unit tests — this repo's history has
  multiple bugs that only a live run surfaced (malformed model output,
  a genuine data-loss bug in the retry path). Don't consider LLM-adjacent
  changes done on unit tests alone.
- Pure logic (parsers, validators, palette/color math, retry semantics)
  should be extracted into standalone functions and unit-tested directly,
  not only exercised indirectly through a React component — see
  `runGeneration.ts` for why: that's exactly the kind of async-plus-retry
  logic where subtle bugs hide, and it wasn't testable until extracted
  out of the component that originally contained it.

## Working in this repo specifically

This codebase is being actively developed by multiple agents/sessions
concurrently, sometimes in the same files you're about to edit. Before a
large rewrite of a file you haven't just read, **re-read it** — don't trust
your memory of its contents from earlier in a long session. If you're mid-
edit on something and suspect another session is touching the same files,
say so and ask before proceeding with something large; silently clobbering
concurrent work is worse than a brief pause to confirm.
