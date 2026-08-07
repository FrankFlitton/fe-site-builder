# React + TypeScript + Vite

## Local configuration

The development proxy reads environment variables from a `.env` file at the
repository root:

```bash
OLLAMA_CLOUD_KEY=...
PEXELS_API_KEY=...
```

`PEXELS_API_KEY` is optional. When present, tool-capable models can call
`search_stock_photos` during generation. The proxy uses the key server-side,
searches Pexels, and returns at most eight attributed candidates. The rendered
site displays photographer/Pexels credit and links back to the source photo.

Pexels issues an API key immediately from its developer dashboard. The builder
must retain the visible Pexels link and photographer credit required by the
[Pexels API guidelines](https://www.pexels.com/api/documentation/).

This template provides a minimal setup to get React working in Vite with HMR and some Oxlint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the Oxlint configuration

If you are developing a production application, we recommend enabling type-aware lint rules by installing `oxlint-tsgolint` and editing `.oxlintrc.json`:

```json
{
  "$schema": "./node_modules/oxlint/configuration_schema.json",
  "plugins": ["react", "typescript", "oxc"],
  "options": {
    "typeAware": true
  },
  "rules": {
    "react/rules-of-hooks": "error",
    "react/only-export-components": ["warn", { "allowConstantExport": true }]
  }
}
```

See the [Oxlint rules documentation](https://oxc.rs/docs/guide/usage/linter/rules) for the full list of rules and categories.
