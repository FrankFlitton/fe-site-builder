# Tech stack & key choices

← [Back to overview](./README.md)

npm workspaces monorepo: three apps, four packages, no build step between them (`moduleResolution: "bundler"`, each package's `main`/`types` point straight at `src/index.ts`). TypeScript `~6.0.2` and Node `>=24.15.0`(the `node:sqlite` built-in requires it) apply repo-wide. Root `vitest`uses a `projects` config so one `npm test` run covers every workspace,
jsdom and server-only packages alike.

## ⚛️ `apps/site-builder` — the chat UI, both renderers

| Choice | Why it's here |
| --- | --- |
| **React 19 + Vite 8 + TypeScript** | The whole client. Vite's dev-server middleware also hosts the structured path's Ollama proxy (see below) — no separate dev server needed. |
| **Zustand 5** | Client state (`sessions.ts`, `brandStore.ts`, `agenticDraftStore.ts`, …). Chosen over context/Redux for low ceremony on a set of largely independent stores rather than one global tree. |
| **`@assistant-ui/react` + `react-markdown`** | Chat-thread primitives (message list, composer, streaming text) instead of hand-rolling one — this app's value is the generation/editing logic, not chat UI plumbing. |
| **Tailwind CSS 4 + shadcn/`radix-ui` + `class-variance-authority` + `tailwind-merge`** | Builder chrome styling. Kept strictly out of the generated-site render path — see the shadow-root note below. |
| **`react-router` 8** | Client-side routing across chat sessions. |
| **Fontsource variable fonts** (DM Sans, Fraunces, Geist) | Bundled builder-chrome typography, self-hosted rather than a runtime Google Fonts fetch. |
| **`ollama` (client lib)** | Used server-side, inside Vite dev-server middleware only — see structured path below. |
| **Vitest + Testing Library + jsdom** | Component/unit tests. jsdom has no real layout engine or canvas, so anything depending on `ResizeObserver`/`getBoundingClientRect` needs an explicit polyfill in `src/test/setup.ts`. |
| **`oxlint`** | Fast Rust-based linting. |

**The generated page never shares a stylesheet with this chrome.** The structured path renders into a real `ShadowRoot` (`attachShadow({mode: "open"})`); the agentic path renders into an `<iframe>` served cross-origin by `apps/preview-host`. Both are deliberate isolation boundaries, not incidental.

## ⚙️ `apps/api` — the agentic path's only server boundary

Plain Node `http`, no framework — `tsx` for dev, `dotenv` for env loading. This is the **only** place `ANTHROPIC_API_KEY` is read; the
browser never sees it. Owns:

- Routing (`chats.ts`, `businessContext.ts`, `agentic.ts`)
- SQLite persistence, via `@fe-site-builder/storage`
- The Claude Agent SDK adapter, via `@fe-site-builder/agentic-engine`
- Serving promoted revisions and the live staging "draft" preview

## ⚙️ `packages/agentic-engine` — the agent runtime

| Choice | Why it's here |
| --- | --- |
| **`@anthropic-ai/claude-agent-sdk`** | Runs the agent loop against a staged project directory with a deliberately minimal tool set — `Read`/`Write`/`Edit`/`Glob`/`Grep` only, no shell, no general web, no sub-agents. |
| **`cheerio`** | Server-side HTML parsing for builder-ID injection, static-project validation, and changed-element diffing after each promotion. |
| **`zod`** | Validates agent-authored output and MCP tool I/O — never trust a model's output as a type without a runtime check. |
| **In-process Pexels MCP tool** | Built with the Claude Agent SDK's own `createSdkMcpServer`/`tool` helpers (not a dedicated Pexels package) — exposes stock-photo search to the agent as a tool call, gated on `PEXELS_API_KEY` being set. |

## 🧩 `packages/preview-runtime` — the only executable code in a preview

Zero framework, zero Node dependency beyond `@fe-site-builder/schema` types. It's serialized via `.toString()` and injected into every agent-authored page under a nonce-bearing CSP — theme tokens, selection, drag/reorder, inline rich-text editing, and a validated `postMessage` protocol (every parent↔iframe message is treated as untrusted until checked). Because it's `.toString()`-serialized rather than imported, it can't pull in the rest of the dependency graph even by accident.

## `packages/schema` — the shared vocabulary

Framework-agnostic types and pure logic used by both generation paths: `SiteDocument`/`SectionNode`/`SiteTheme`, the structured path's section variant registry, brand-profile types, and theme/palette derivation via **`colord`**. Also owns the runtime validation guards (`validate.ts`) that untrusted LLM output has to pass before either path trusts it as a typed value.

## 🗄️🪣 `packages/storage` — persistence, deliberately split in two

**Node's built-in `node:sqlite`** (`DatabaseSync`) — no `better-sqlite3 or ORM. Three tables: `chats`, `agentic_revisions`, `business_context`. Enforces optimistic concurrency on revision promotion
(`RevisionConflictError` on a stale write).

Metadata lives in that SQLite file; the **actual revisioned static project files** (HTML/CSS/`manifest.json`) live in a separate on-disk
tree (`chat-projects/<chatId>/revisions/<n>/`, promoted via an atomic`fs.rename`). These are two genuinely different storage layers — worth calling out explicitly since it's easy to assume "the database" holds everything.

## `apps/preview-host` — a zero-dependency reverse proxy

No proxy library — just Node's `http.createServer` + `http.request`. Its only job is giving every promoted revision an
isolated origin (`http://<chat-id>--<revision>.portico.localhost:8788/`) so agent-authored pages can't reach the builder's own origin or cookies.

## External services

| Service | Used by | Notes |
| --- | --- | --- |
| **Ollama Cloud** | Structured path | Streamed NDJSON chat completions; key held server-side in Vite middleware, never reaches the browser. |
| **Anthropic API**, via Claude Agent SDK | Agentic path | The only LLM call that can write files, constrained to a staging directory. |
| **Pexels** | Both paths (optional) | Stock-photo search — structured path via `apps/site-builder/server`, agentic path via the in-process MCP tool above. Both paths degrade to placeholders without a key, not a hard failure. |

## Key architectural choices (see [`design-note.md`](../design-note.md) for the full rationale)

- **Agentic-over-structured as the default path.** A frontier model composing a bespoke static site beats a fixed section registry on
  visual range, at the cost of adding a server boundary — judged worth it for a time-boxed project rather than building out enough templates to cover expressive designs.
- **The preview is a genuine artifact, not a mock.** The agent writes the same `manifest.json`/pages/assets that would ship to Vercel or Netlify. Navigation comes from the manifest, not a hard-coded single page.
- **Builder-owned element identity, not source-line references.** The builder assigns `data-builder-id` after validation, so a selection survives the agent rewriting nearby markup — see [`docs/adr/0003-builder-owned-element-identities.md`](../adr/0003-builder-owned-element-identities.md).
- **Validate before promote, always.** Scripts, inline handlers, frames, and unsafe files are rejected before a revision is ever served; one bounded repair attempt on failure; optimistic concurrency prevents a stale write from clobbering a newer revision.
