# Site Builder app

The Vite/React client for the conversational website builder. It owns the
chat experience, structured document preview, brand settings, optimistic
session state, and the agentic iframe editor.

## Development

Run the complete stack from the repository root:

```bash
npm run dev
```

The app runs at `http://portico.localhost:5173`. Its API is normally
`http://app.portico.localhost:8787`; set `VITE_API_ORIGIN` only when using
another API origin. Agentic previews use `VITE_PREVIEW_ORIGIN` (normally
`http://portico.localhost:8788`, with each preview served from
`<chat-id>--<revision>.portico.localhost:8788`).

## Key boundaries

- Structured generation uses the `@fe-site-builder/schema` document contract.
- Agentic HTML is rendered only from revisioned projects through a sandboxed,
  cross-origin iframe. The client never receives provider credentials.
- Browser state is optimistic. SQLite-backed artifacts and business context
  are owned by `apps/api`.

Run `npm test -w site-builder`, `npm run typecheck -w site-builder`, or
`npm run build -w site-builder` from the repository root for package-scoped
checks.
