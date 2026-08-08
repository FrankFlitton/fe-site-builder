# Preview runtime

The only executable code injected into agent-authored static previews. It is
browser-safe and self-contained: it applies trusted theme tokens, validates
and sends `postMessage` events, supports selection, drag/reorder, inline rich
text editing, page navigation, scroll restoration, and demo forms.

Generated HTML may not contain scripts. `apps/api` serializes this runtime into
each response under a nonce-bearing CSP. Keep this package free of Node-only
code and treat every parent/iframe message as untrusted until validated.

```bash
npm test -w @fe-site-builder/preview-runtime
npm run typecheck -w @fe-site-builder/preview-runtime
```
