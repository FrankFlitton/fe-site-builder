# Schema

Framework-agnostic shared contracts and pure logic for the builder.

It defines structured `SiteDocument` sections and themes, brand/profile
shapes, agentic manifests and revisions, editor commands, preview runtime
messages, validation guards for untrusted data, and palette derivation.

This package intentionally has no React, Node-only, filesystem, or DOM
dependency. Browser and server callers import source directly through npm
workspaces.

```bash
npm test -w @fe-site-builder/schema
npm run typecheck -w @fe-site-builder/schema
```
