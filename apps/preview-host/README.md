# Preview host

A local-only reverse proxy that gives every promoted agentic revision an
isolated origin:

```text
http://<chat-id>--<revision>.portico.localhost:8788/
```

It accepts only that host shape and forwards requests, preserving `Host`, to
the API service (default `http://app.portico.localhost:8787`). The API remains
responsible for authorization, validation, CSP, and reading revision files.

## Development

Root `npm run dev` starts this automatically. Run it alone with:

```bash
npm run dev -w @fe-site-builder/preview-host
```

Use `PREVIEW_HOST_PORT` to change `8788` and `PREVIEW_API_ORIGIN` to change
the upstream API origin. Keep `VITE_PREVIEW_ORIGIN` in the client aligned with
the selected host port.
