# Storage

Server-only SQLite persistence for chats, canonical business context, and
agentic revision metadata. SQLite is the source of truth; browser local state
is not imported into it automatically.

`SiteBuilderStorage` creates and migrates its schema on construction. It also
enforces optimistic revision promotion, so stale editor or agent writes fail
with `RevisionConflictError` rather than overwriting a newer revision.

```bash
npm test -w @fe-site-builder/storage
npm run typecheck -w @fe-site-builder/storage
```
