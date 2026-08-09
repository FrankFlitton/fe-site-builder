# API service

The Node HTTP boundary for the agentic path. It owns SQLite persistence,
revisioned static projects, the Claude Agent SDK adapter, and static preview
responses. It must never run in the browser.

## Development

Normally started by root `npm run dev` at `http://app.portico.localhost:8787`.

```bash
npm run dev -w @fe-site-builder/api
```

Environment variables are loaded from the repository-root `.env`:

- `ANTHROPIC_API_KEY` enables the Claude HTML agent.
- `CLAUDE_AGENT_MODEL` overrides the default `haiku` model alias.
- `PEXELS_API_KEY` enables the agent's constrained Pexels search tool.
- `SITE_BUILDER_DATA_DIR` overrides the ignored `data/` directory.
- `BUILDER_ORIGIN` defaults to `http://portico.localhost:5173`.

The API stores canonical business context in SQLite and loads it immediately
before every agent run. It serves only validated, promoted revisions; the
local preview host proxies revision-origin requests to it.
