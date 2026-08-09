# Portico

## Agentic HTML preview (development)

The structured builder remains available by default. The `Agentic HTML` mode
renders only promoted static project revisions from the API. Start the local
app, API, and revision-host services from the repository root:

```bash
npm run dev
```

The API stores its SQLite database and revisioned projects under `data/`
(ignored by Git). The preview host serves each immutable revision at
`http://<chat-id>--<revision>.portico.localhost:8788/`, forwarding only to
the local API. Set `BUILDER_ORIGIN` when the Vite origin differs from
`http://portico.localhost:5173`. `PREVIEW_HOST_PORT`, `PREVIEW_API_ORIGIN`,
and `VITE_PREVIEW_ORIGIN` can override the default preview-host arrangement.

To enable Agentic HTML generation, add `ANTHROPIC_API_KEY` to the root `.env`.
Optionally set `CLAUDE_AGENT_MODEL` (the default is `haiku`). The API starts the
Claude Code SDK only on the server and constrains it to a staged static project;
no provider credential is read by the browser. Without this key, structured
generation still works and Agentic mode reports that generation is unavailable.

Portico is a frontend-only, conversational website builder. Describe a site
in a chat interface; an LLM builds it as a structured document and it
renders live in a sandboxed preview beside the chat. Further conversation
refines it — including a select mode for targeting edits at a specific
section.

For the architecture and the reasoning behind the key decisions (why a
structured document instead of raw HTML, how streaming/select-mode/theming
work), see [`docs/`](./docs), especially
[`agentic-landing-page-builder-technical-design.md`](./docs/agentic-landing-page-builder-technical-design.md)
and [`select-mode-and-quick-edit-design.md`](./docs/select-mode-and-quick-edit-design.md).
Agent-facing conventions live in [`AGENTS.md`](./AGENTS.md).

## Prerequisites

- Node.js — an even-numbered LTS release (20 or 22) is recommended. Vitest
  4 warns on odd-numbered/non-LTS Node versions (e.g. 23); the app still
  runs, but stick to an LTS version if you hit anything strange.
- npm (this is an npm-workspaces monorepo — don't use yarn/pnpm here).
- An [Ollama Cloud](https://ollama.com) account and API key.

## Setup

```bash
npm install
```

Create a `.env` file at the **repository root** (not inside
`apps/site-builder`):

```bash
OLLAMA_CLOUD_KEY=your-ollama-cloud-key
ANTHROPIC_API_KEY=your-anthropic-key
PEXELS_API_KEY=your-pexels-key   # optional
```

| Variable | Required | What it does |
| --- | --- | --- |
| `OLLAMA_CLOUD_KEY` | **Yes** | Ollama Cloud API key — [ollama.com/settings/keys](https://ollama.com/settings/keys). Without this, generation fails immediately with a clear error; nothing else about the app depends on it. |
| `ANTHROPIC_API_KEY` | **Yes** | Claude Console API Key - [platform.claude.com/settings/keys](https://platform.claude.com/settings/keys) Without this the agent generation mode fails completely. |
| `PEXELS_API_KEY` | No | Lets the model search Pexels for real stock photos when a page needs one. Without it, generation still works, it just won't fetch real photos. |

Both keys are read **server-side only**, inside Vite dev-server middleware
(`apps/site-builder/server/`) — they're proxied through same-origin
`/api/*` routes and never shipped to the browser bundle. Never commit
`.env` (it's gitignored) and never rename these to a `VITE_`-prefixed
variable, which *would* get inlined into the client bundle.

## Running it

```bash
npm run dev
```

Starts the colored local-stack log for the app at
`http://portico.localhost:5173`, the API at
`http://app.portico.localhost:8787`, and revision previews at
`http://<chat-id>--<revision>.portico.localhost:8788`. That's it — install,
add the key, run dev.

## Other scripts (all run from the repo root)

```bash
npm test           # vitest across every workspace package
npm run typecheck  # tsc --noEmit across every workspace package
npm run build       # production build of apps/site-builder
```

## Project structure

```
apps/api/                # API, SQLite, revision validation, agent adapter
apps/preview-host/       # local revision-origin proxy (`*.portico.localhost:8788`)
apps/site-builder/       # the Vite + React + TypeScript app
  server/                 # Vite dev-server middleware: LLM proxy, stock-photo search
  src/
    chat/                  # generation loop (streaming, retry, onboarding)
    components/             # app shell, sidebar, brand settings
    editor/                  # select-mode / quick-edit overlay
    llm/                      # system prompt, streaming client, response parser
    preview/                   # shadow-DOM sandboxed renderer
    store/                      # zustand stores (sessions, brand, model, selection)
packages/schema/           # framework-agnostic types + pure logic (no React/DOM)
docs/                       # design docs and original assignment research
```

## Known rough edges

Node versions outside Vitest's supported range (see Prerequisites) print an
`EBADENGINE` warning on install — harmless, everything still works.
