# Agentic engine

Server-only implementation of the revisioned static-HTML generation path.
It stages a project copy, lets the constrained Claude Agent SDK edit only that
directory, validates the result, and atomically promotes a new revision.

## Safety model

- Allowed project tools: `Read`, `Write`, `Edit`, `Glob`, and `Grep`.
- Shell, general web access, subagents, and filesystem access outside staging
  remain unavailable.
- Optional Pexels search is an in-process, key-owning MCP tool.
- The vendored `frontend-design` official plugin supplies design guidance only;
  MCP discovery is disabled for it.
- Static projects permit manifest, pages, styles, and local assets only.

`AgenticProjectService` also applies revisioned editor commands, including
safe inline rich-text formatting and local image replacement.

```bash
npm test -w @fe-site-builder/agentic-engine
npm run typecheck -w @fe-site-builder/agentic-engine
```
