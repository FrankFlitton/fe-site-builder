/**
 * The pure, framework-agnostic half of builder-owned element identity (see
 * `docs/adr/0003-builder-owned-element-identities.md`). `packages/agentic-engine`
 * (cheerio, Node-side) imports this directly. `packages/preview-runtime`'s
 * `installPreviewRuntime` cannot: it is serialized via `.toString()` and
 * injected as a standalone script, so it keeps its own inline copy of this
 * same hash — see the parity test in both packages that keeps them in sync.
 */

/** Elements eligible for builder-ID decoration. */
export const EDITABLE_ELEMENT_SELECTOR = "main,section,article,aside,header,footer,nav,div,figure,form,ul,ol,li,h1,h2,h3,h4,h5,h6,p,blockquote,pre,button,a,label,input,textarea,select,img,picture,video,audio";

/** Shape an existing `data-builder-id` value must match to be preserved. */
export const BUILDER_ID_PATTERN = /^[A-Za-z0-9_-]+$/;

/** Deterministic, non-cryptographic FNV-1a hash used to derive a stable builder ID from an element's path. */
export function builderIdHash(value: string): string {
  let hash = 2_166_136_261;
  for (let index = 0; index < value.length; index++) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16_777_619);
  }
  return (hash >>> 0).toString(36);
}
