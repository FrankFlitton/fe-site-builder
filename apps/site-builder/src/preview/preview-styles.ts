/**
 * Base stylesheet for the sandboxed preview. Deliberately not Tailwind —
 * the whole point of the shadow boundary is that the generated site
 * doesn't depend on (or leak into) the builder's utility classes.
 * Theme tokens cascade via CSS custom properties keyed off data
 * attributes, so a node's `theme` override (e.g. inverted + accent)
 * automatically applies to everything beneath it without touching
 * sibling subtrees.
 */
export const previewBaseStyles = `
  :host {
    all: initial;
    display: block;
    font-family: system-ui, -apple-system, sans-serif;
  }
  .shadow-preview-root, .pv-page {
    display: block;
  }
  .pv-page * {
    box-sizing: border-box;
  }

  .pv-node[data-appearance="light"] { --pv-bg: #ffffff; --pv-fg: #111827; }
  .pv-node[data-appearance="dark"] { --pv-bg: #111827; --pv-fg: #f9fafb; }
  .pv-node[data-appearance="inverted"] { --pv-bg: #111827; --pv-fg: #f9fafb; }

  .pv-node[data-palette="brand"] { --pv-accent: #7c3aed; }
  .pv-node[data-palette="neutral"] { --pv-accent: #4b5563; }
  .pv-node[data-palette="accent"] { --pv-accent: #ea580c; }

  .pv-node[data-density="compact"] { --pv-section-padding: 24px 16px; }
  .pv-node[data-density="normal"] { --pv-section-padding: 48px 32px; }
  .pv-node[data-density="spacious"] { --pv-section-padding: 80px 48px; }

  .pv-node[data-radius="none"] { --pv-radius: 0px; }
  .pv-node[data-radius="soft"] { --pv-radius: 8px; }
  .pv-node[data-radius="round"] { --pv-radius: 999px; }

  .pv-section {
    background: var(--pv-bg, #ffffff);
    color: var(--pv-fg, #111827);
    padding: var(--pv-section-padding, 48px 32px);
  }
  .pv-heading {
    font-size: 32px;
    font-weight: 600;
    margin: 0 0 12px;
  }
  .pv-text {
    font-size: 16px;
    line-height: 1.6;
    margin: 0 0 16px;
  }
  .pv-button {
    background: var(--pv-accent, #4b5563);
    color: #fff;
    border: none;
    border-radius: var(--pv-radius, 8px);
    padding: 10px 20px;
    font-size: 15px;
    cursor: pointer;
  }
  .pv-image {
    max-width: 100%;
    display: block;
    border-radius: var(--pv-radius, 0px);
  }
  .pv-container {
    display: block;
  }
`;
