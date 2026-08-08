---
name: site-validator
description: Content rules every generated page must pass before the project is saved — use the check_page_html tool to verify each page before finishing.
---

# Site validator

Every page file (`pages/*.html`) is checked against these rules before the
project is saved as a revision. A page that fails is rejected outright and
the whole turn has to be retried from the top — catch violations yourself
before that happens, not after.

## Rules

- No `<script>` tags, inline event-handler attributes (`onclick`, `onload`,
  `onmouseover`, and so on), `<iframe>`, `<object>`, `<embed>`, or `<base>`
  elements — anywhere in the page, for any reason. This project has no
  execution sandbox for generated pages, so none of these are ever
  permitted. There is no exception for a seemingly harmless inline handler
  or a "just this once."
- Do not add or intentionally remove `data-builder-id` or
  `data-builder-dropzone` attributes. The builder decorates eligible elements
  with its own editor metadata only after the page passes validation.

## Before finishing

Call `check_page_html` with the complete HTML of every page you write or
edit, and fix anything it reports before ending your turn. Don't guess
whether a page passes — check it, for every page, every time you change one.
