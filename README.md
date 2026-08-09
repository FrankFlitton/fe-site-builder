# Portico

Portico is a frontend-only, conversational website builder. Describe a site
in a chat interface; an LLM builds it and it renders live in a sandboxed
preview beside the chat. Further conversation refines it — including
selecting specific elements to target an edit precisely.

> 📖 For a guided, diagram-driven tour of the system architecture, see
> **[the system-overview walkthrough](docs/presentation/README.md)**.

## Features

**Guided onboarding.** A short business-discovery flow captures your
business name, offerings, audience, and voice up front, so every generation
afterward is grounded in an approved brand profile instead of starting from
a blank prompt.

![Guided onboarding flow](docs/screenshots/onboarding.png)

**Campaign brief builder.** Starting from a specific promotion, seasonal
campaign, or event pre-fills a structured brief (campaign type, goal, offer,
audience, timing) that feeds directly into generation, instead of writing a
free-text prompt from scratch.

![Campaign brief builder](docs/screenshots/brief-builder.png)

**Click-to-reference visual editor.** Select any element in the live
preview and it's ready to hand off to the assistant — the toolbar offers
quick inline edits (text, color, image) and "Ask AI" attaches the element as
a removable chip on your next message, so the model edits exactly the node
you meant.

![Selecting an element and referencing it to the assistant](docs/screenshots/editor.png)

**Multi-select editing.** Shift/cmd-click to toggle individual elements, or
drag a marquee across several blocks at once — selection groups to the
right structural level automatically, so dragging over a card's heading and
button selects the card, not each child separately.

![Marquee-selecting multiple blocks at once](docs/screenshots/multi-select.png)

**Drag-and-drop reordering.** Reorder sections and blocks directly in the
preview; drop indicators show exactly where a block will land before you
release.

![Reordering a block by dragging it in the live preview](docs/screenshots/drag-and-drop.png)

**Queued messages.** Send a follow-up while the assistant is still working
and it queues behind the current run instead of getting lost or interrupting
it — useful for stacking up several refinements in a row.

![A follow-up message queued behind an in-progress generation](docs/screenshots/queued-messages.png)

**Real stock photography.** Generation searches Pexels for photos that
actually match the business and page — not placeholders — and credits them
automatically.

![A generated page using real, credited Pexels stock photography](docs/screenshots/stock-images.png)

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
