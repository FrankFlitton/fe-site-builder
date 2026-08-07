# Agentic Landing-Page Builder — Technical Design

## Status and scope

**Proposal — prototype-ready.**

This design describes a browser-first website builder for producing and iteratively editing polished marketing landing pages and one-page small-business sites. The model produces a constrained, semantic `SiteDocument`; the application renders it in a sandboxed preview. It does not generate or edit a source-code project as its primary representation.

The initial model can be any Frio Llama 1 variant exposed through chat completions. Model quality affects copy and choice of composition, but correctness and visual consistency come from the document schema, a curated component/section library, deterministic token resolution, and validation in the application.

The goal is not arbitrary HTML generation. The goal is consistently good-looking, brand-aware sites that remain precisely editable after many turns.

## Product principles

1. **The model is an art director working in a design language, not a CSS author.** It selects compositions, section variants, copy, and asset roles. The renderer owns responsive layout, accessibility, token resolution, loading behavior, and interaction states.
2. **A design system should constrain the model productively.** “Beautiful” is more reliably achieved from well-composed primitives than by granting unlimited HTML/CSS freedom.
3. **All edits are scoped, versioned operations.** An edit must be attributable to selected nodes or an explicitly declared page-level target, and it must not silently overwrite concurrent user work.
4. **Brand information is canonical data, not conversation history.** Logos, colors, fonts, and uploaded images live in a durable project profile and are referenced by ID.
5. **The preview is the source of truth for visual QA.** Use deterministic checks first and optional screenshot critique second; do not rely on a model to infer whether arbitrary CSS is accessible or responsive.

## Architecture

```text
User request + selection
        │
        ▼
Context assembler ─────► brand/profile + selected subtree + asset shortlist
        │                         │
        ▼                         ▼
Planner (only when needed)   canonical SiteDocument (revision N)
        │                         │
        ▼                         ▼
Constrained completion ──► validated patch operations ──► reducer
                                                        │
                                                        ▼
                                               document revision N + 1
                                                        │
                                                        ▼
                                           section renderer + streamed preview
                                                        │
                                                        ▼
                                      deterministic QA + optional screenshot critic
```

### Generation modes

| Mode | When used | Model output | UI behavior |
| --- | --- | --- | --- |
| Initial build | A new business/site request | `set_site_foundation`, then ordered `upsert_section` operations | Theme resolves immediately; each complete section appears as it streams. |
| Targeted edit | A selected section/node or an unambiguous request | Small set of operations restricted to a target scope | Highlight changed nodes and preserve every unaffected node. |
| Restyle | “Make it warmer/minimal/luxury” or a brand update | Token/variant changes plus only necessary content/asset edits | Show before/after diff; retain hierarchy and content unless asked otherwise. |
| Repair | Validation or visual QA fails | A remediation patch with a check identifier | Never replace the whole page for a local violation. |

The system should use a short planning completion for a materially new page or a broad redesign, then a separate generation completion. Simple copy or color edits skip planning. This separates creative composition decisions from deterministic mutation and prevents the final generator from spending its limited output budget reasoning in prose.

## Canonical project state

Persist a versioned project object locally for the prototype. A server may later own the same record without changing the client contract.

```ts
type Project = {
  id: string;
  revision: number;
  brand: BrandProfile;
  assets: AssetCatalog;
  site: SiteDocument;
  history: ProjectOperation[]; // bounded undo/redo log, not LLM context
};
```

### Brand profile

`BrandProfile` is the compact, canonical answer to “what must this site feel like?” It is created from onboarding, manually editable, and refreshed when the user changes an asset or color.

```ts
type BrandProfile = {
  name: string;
  industry?: string;
  audience?: string;
  positioning?: string;
  voice?: "warm" | "confident" | "playful" | "refined" | "direct";
  desiredAction?: string;
  logoAssetId?: string;
  palette: {
    primary: ColorToken;
    secondary?: ColorToken;
    accent?: ColorToken;
    neutralHint?: "warm" | "cool" | "neutral";
  };
  typography?: TypographySelection;
  styleSignals?: string[]; // e.g. ["editorial", "sunlit", "handcrafted"]
  constraints?: string[]; // e.g. ["do not use claims about medical outcomes"]
};
```

The model receives a compact `BrandCapsule` derived from this profile, not the original uploads, verbose questionnaires, or every past chat message. Example:

```json
{
  "brand": "Moss & Mortar",
  "business": "residential landscape studio in Portland",
  "voice": "warm, assured, quietly premium",
  "goal": "book a site consultation",
  "visual_direction": ["editorial", "organic", "sunlit"],
  "palette": { "primary": "#274D3C", "accent": "#D2A05A", "neutral": "warm" },
  "logo": "asset_logo_01"
}
```

## Typography system

Typography is a first-class brand decision, not a CSS escape hatch. It materially changes the perceived category and quality of a landing page, so the builder needs two complementary paths:

1. **Curated pairings** give the model a small, reliable, design-forward palette.
2. **A Google Fonts picker** gives the user control over the final display/body family without asking the model to browse thousands of families.

The design research in [`initial research/design twitter fonts research.txt`](initial%20research/design%20twitter%20fonts%20research.txt) supports the first choice: distinctive display faces paired with a calm, highly legible sans produce a more intentional result than a generic default pair. It specifically identifies `Clash Display`/`Cabinet Grotesk` + `Satoshi`, single-family Satoshi/General Sans systems, and `Geist`-based systems as useful modern starting points. Treat those as curated, licensed assets—not as names for the model to invent.

### Font catalog and persisted selection

```ts
type FontSource = "google" | "bundled" | "hosted";

type FontFamily = {
  id: string;                 // e.g. "google:DM_Sans", "bundled:geist", or "hosted:satoshi"
  family: string;
  source: FontSource;
  category: "serif" | "sans-serif" | "display" | "monospace" | "handwriting";
  axes?: Array<{ tag: string; min: number; max: number }>;
  weights: number[];
  italic: boolean;
  subsets: string[];
  licenseUrl?: string;
  cssUrl?: string;            // generated by the application, never model output
};

type TypographySelection = {
  displayFamilyId: string;
  bodyFamilyId: string;
  uiFamilyId?: string;        // defaults to body
  displayWeight: number;
  bodyWeight: number;
  languageSubsets: string[];
  fallback: "system-sans" | "system-serif";
};
```

The project stores IDs and selected axes/weights, never an arbitrary `<link>` URL or `font-family` string supplied by the model. The renderer looks up the records, generates approved CSS font requests, and always emits a generic fallback stack.

### Curated library

The initial library should contain a small number of vetted pairings. It should include the families called out by the research—`Satoshi`, `Cabinet Grotesk`, `Clash Display`, and `Geist`—only after their exact licenses and distribution method are recorded. Prefer WOFF2 variable fonts when the family supplies them; the research correctly notes that this permits flexible hierarchy without loading separate files for every weight.

Suggested initial pairings:

| Pairing ID | Display | Body | Intended use |
| --- | --- | --- | --- |
| `crafted-editorial` | Clash Display or Cabinet Grotesk | Satoshi | Brand-forward studios, hospitality, high-end local services. |
| `modern-neutral` | Satoshi | Satoshi or General Sans | Cohesive, understated small-business landing pages. |
| `precise-product` | Geist | Geist | SaaS, tools, technical consultants; use Geist Mono only for small metadata accents. |
| `expressive-serif` | Approved free serif | Satoshi or Geist | Editorial story-led brands; body remains a highly legible sans. |

Fontshare-style fonts are **not** part of Google Fonts. Fontshare's ITF Free Font License permits use but prohibits distributing/copying the files and web-font serving without written consent. Therefore Satoshi, Cabinet Grotesk, and Clash Display are modeled as `hosted` Fontshare API/CDN resources—not files bundled into this repository—unless the project obtains explicit written permission. Geist is licensed under the SIL Open Font License and may be bundled with its license notice. Keep all hosted URLs and license records in the vetted catalog rather than model output. [Fontshare ITF Free Font License](https://www.fontshare.com/licenses/itf-ffl), [Geist license](https://github.com/vercel/geist-font)

### Google Fonts picker

Google Fonts provides a Developer API that returns the current family catalog and metadata including categories, variants, subsets, axes, tags, and files. It supports filters such as category and capabilities (`VF`, `WOFF2`) and sorting by popularity, trend, date, style count, or alphabetically. [Google Fonts Developer API](https://developers.google.com/fonts/docs/developer_api)

Implement the picker as follows:

1. A small server/proxy job fetches the Google Fonts catalog, normalizes it to `FontFamily` records, and caches it (for example, daily). It protects the API key and avoids making the picker depend on a full external catalog request on every keystroke.
2. The UI loads the cached index and offers search, category, language/subset, variable-font and popularity/trending filters. It shows a real preview string using the selected display/body pairing.
3. When a user selects a family, the app persists a `TypographySelection` and updates the renderer immediately. The model sees the final family names/roles in the compact `BrandCapsule` but cannot substitute them unless the user asks for a type change.
4. The font loader requests only the selected families, axes/weights and language subsets, with `font-display: swap`; preloading is reserved for an above-the-fold display face that is actually used. Google’s CSS API supports requesting specific families/styles and controlling loading with `font-display`; it also recommends a generic fallback. [Google Fonts CSS API](https://developers.google.com/fonts/docs/getting_started)

The picker should not make all Google Fonts equally prominent in the generation flow. A user may choose any supported family, but the model’s automatic recommendations should draw from the curated pairing library plus a short, filtered set of compatible Google alternatives. This preserves creative control without returning the model to an unbounded font search problem.

### Typography guardrails

- Limit a site to two font families in the initial release (one display, one body); `uiFamily` defaults to body.
- Use at most three requested weights per family until measured performance supports more. Prefer a compatible variable-font range where available.
- Verify that the chosen family supports the user’s required scripts before applying it; otherwise retain the fallback for unsupported characters.
- A section may adjust type scale, weight, casing, or semantic role, but it cannot introduce a third family.
- Do not use display or handwriting fonts for long body copy, forms, or primary navigation.
- The type preview is part of the theme picker and should render the actual headline and paragraph content, not only an isolated alphabet sample.

## Design language

The existing `palette`, `appearance`, `density`, `radius`, and `typography` inheritance model is a useful start. It should evolve from five coarse labels into a tokenized theme plus a section composition library.

### Theme versus brand versus local override

| Layer | Responsibility | Model can change it? |
| --- | --- | --- |
| Brand profile | The identity supplied or approved by the user: logo, brand colors, voice, fonts, constraints | Yes, only with an explicit brand-level request or onboarding confirmation. |
| Site theme | A coherent creative direction selected for the page: e.g. `editorial-garden`, `warm-studio`, `bold-local-service` | Yes, on initial build or broad restyle. |
| Semantic tokens | Resolved colors, type scale, spacing, elevation, borders, motion and container widths | Indirectly, through approved token choices; never as arbitrary inline CSS. |
| Section variant | The layout/composition: `hero.split-image`, `proof.logo-row`, `services.icon-grid` | Yes, from a finite registry. |
| Node override | Intentional local emphasis such as a dark call-to-action band | Yes, sparingly and validated. |

### Token model

Do not expose raw CSS values for normal generation. Store semantic values, resolve them to CSS custom properties at render time, and verify contrast before accepting a theme. The model should reason in words such as `surface.brand`, `content.inverse`, and `action.primary`, not `#7c3aed` or `px-12`.

```ts
type SiteTheme = {
  id: ThemeId; // selected base theme family
  color: {
    canvas: SemanticColor;
    surface: { default: SemanticColor; subdued: SemanticColor; strong: SemanticColor };
    content: { primary: SemanticColor; secondary: SemanticColor; inverse: SemanticColor };
    action: { primary: SemanticColor; primaryText: SemanticColor; secondary: SemanticColor };
  };
  type: { display: TypeScale; heading: TypeScale; body: TypeScale; eyebrow: TypeScale };
  space: "compact" | "comfortable" | "generous";
  shape: { radius: "square" | "soft" | "pill"; border: "none" | "subtle" | "strong" };
  imageTreatment: "natural" | "warm" | "monochrome" | "duotone";
  motion: "none" | "subtle";
};
```

The renderer translates resolved tokens to CSS custom properties. CSS custom properties are a good fit because they cascade, can be changed at runtime, and make nested theming hooks explicit. Modern browser guidance also recognizes higher-order design tokens such as density modes and themes as a useful responsive design pattern. [Chrome: CSS custom properties](https://developer.chrome.com/blog/css-variables-why-should-you-care), [Chrome: design-token reactivity](https://developer.chrome.com/docs/modern-web-guidance/use-cases?hl=en#design-token-reactivity)

### Base themes

Ship a deliberately small set of high-quality theme families, each tested against every supported variant. Four is plenty for a first release:

| Theme family | Best fit | Visual rules |
| --- | --- | --- |
| `editorial-craft` | restaurants, design studios, florists, wellness | Large expressive display type, generous whitespace, warm neutrals, photographic storytelling. |
| `modern-service` | trades, consultants, local professional services | Direct hierarchy, high-contrast CTA, trust cues above the fold, structured cards. |
| `playful-community` | events, classes, family businesses, creators | Bright accent use, softer shapes, friendly illustrations/photos, short copy. |
| `quiet-luxury` | hospitality, premium home services, boutiques | Restrained palette, large imagery, thin rules, minimal card chrome, slower visual rhythm. |

A base theme is not just colors. It defines a compatible set of typography pairings, image crop/treatment rules, spacing rhythm, safe section variants, and transition behavior. This is the practical source of “beautiful” output.

### Section registry

Replace the current generic `container`, `heading`, `text`, `button`, and `image` vocabulary as the main authoring contract with semantic sections and named variants. Keep low-level nodes as renderer internals where useful.

```ts
type SectionNode = {
  id: string;
  kind:
    | "site-header" | "hero" | "social-proof" | "services" | "story"
    | "gallery" | "process" | "testimonials" | "faq" | "cta" | "contact" | "footer";
  variant: string; // validated against the registry for `kind`
  content: Record<string, ContentValue>;
  assets?: Record<string, AssetRef | AssetRef[]>;
  theme?: SectionThemeOverride;
};
```

Examples of constrained, high-value variants:

- `hero.split-image`, `hero.centered-poster`, `hero.service-proof`
- `services.icon-grid`, `services.editorial-list`, `services.image-cards`
- `social-proof.logo-row`, `social-proof.stat-strip`, `social-proof.quote`
- `cta.dark-band`, `cta.image-overlay`, `cta.minimal`

Each variant owns its responsive layout, semantic HTML, image aspect-ratio reservation, keyboard behavior, and copy-length constraints. The model chooses from explicit options. It should not invent classes or properties the renderer will ignore.

Support only 20–30 variants at first. A smaller library with strong typography and spacing is better than a broad library of inconsistent components.

## Asset library without context rot

### Asset ingestion

Each upload is stored once and represented with structured, searchable metadata:

```ts
type Asset = {
  id: string;
  url: string;
  kind: "image" | "logo" | "icon" | "font";
  width?: number;
  height?: number;
  aspectRatio?: number;
  altText: string;
  tags: string[];
  dominantColors?: string[];
  focalPoint?: { x: number; y: number };
  orientation?: "portrait" | "landscape" | "square";
  embedding?: number[]; // optional server-side/search index only
};
```

At ingestion, derive alt text, subject tags, orientation, dominant colors, a focal point, and appropriate responsive crops. The original binary should never be copied into an LLM prompt.

### Retrieval contract

The model calls an `asset_search` tool (or receives its result from the orchestration layer) with a role-specific query. The tool returns a short contact-sheet-like metadata list of IDs and URLs—typically 6–12 candidates. The final document stores only `assetId` plus crop/treatment intent.

```json
{
  "role": "hero-image",
  "query": "craftspeople installing a stone garden path in daylight",
  "orientation": "landscape",
  "limit": 8,
  "preferBrandAssets": true
}
```

The orchestration layer may include the actual image thumbnails only if the selected model is vision-capable. For text-only models, the curated metadata is enough to select assets accurately. Do not ask a text-only model to reason about raw image pixels.

### Brand safety rules

- Logo use requires `logoAssetId`; it is rendered by the application, not redrawn by the model.
- Uploaded brand assets rank ahead of stock/placeholder assets.
- Every content image must have a meaningful alt text; decorative images are explicitly marked decorative.
- A section can refer only to catalog IDs. Arbitrary remote image URLs are disallowed in the normal path.
- If no suitable asset exists, use an explicit `needs_asset` placeholder and tell the user what would improve the page. Do not silently use misleading stock imagery.

## LLM protocol

### Required context per call

The context assembler sends the smallest authoritative packet needed to perform the request:

1. Stable system instructions and the JSON schema/function definitions.
2. The compact `BrandCapsule` and current theme summary.
3. The user’s newest instruction and selected node IDs (if any).
4. For a local edit: target subtree, minimal ancestry needed to understand it, and a short summary of neighboring sections.
5. The valid variants and content fields for the target kinds.
6. A retrieved shortlist of relevant assets.
7. Current `revision` and an operation budget.

It does **not** send the full chat transcript, all prior model JSON, every project asset, or the whole site for a small edit. Store summaries as project state, not messages. This is the main protection against context growth and “the model forgot the brand.”

For an initial build, send a `PageBrief` and the full section registry summary, but still avoid raw asset blobs. For a broad restyle, send a document outline plus the theme/variant map; retrieve full section content one section at a time if needed.

### Output: operations, not full page rewrites

Replace the current “re-emit every page section” completion contract with versioned, schema-validated operations. They are both easier to stream and safer to apply.

```ts
type ProjectOperation =
  | { op: "set_site_foundation"; baseRevision: number; theme: ThemeInput; pageTitle?: string }
  | { op: "upsert_section"; baseRevision: number; section: SectionNode; position: number }
  | { op: "patch_section"; baseRevision: number; targetId: string; changes: SectionPatch }
  | { op: "remove_section"; baseRevision: number; targetId: string }
  | { op: "set_brand"; baseRevision: number; changes: BrandPatch }
  | { op: "message"; text: string };
```

Requirements:

- Each operation includes `baseRevision` and is rejected if it is stale.
- A targeted request has an allowlist of target IDs. The reducer rejects out-of-scope mutations.
- Operations are schema-validated and semantically validated before rendering.
- The first accepted operation can establish theme/foundation; each subsequent complete `upsert_section` can render immediately.
- The final `message` summarizes what changed and any intentionally unresolved content.

Use native structured output/function calling where the selected completion provider supports it. For a prototype text stream, JSON objects can still be parsed incrementally, but validation must be strict. The existing permissive `isSiteNode` check should be strengthened to validate recognized node kinds, allowed props, theme enum values, unique IDs, required/allowed fields, depth, asset IDs, URL policy, and text length.

### Generation prompt shape

The exact words will evolve with model testing, but the durable instruction hierarchy is:

```text
Role: You are an expert landing-page art director working inside a fixed design system.

Success: create a clear, credible, conversion-oriented one-page site that matches the Brand Capsule.

Design rules:
- Choose one coherent art direction; do not mix styles.
- Start with the business value and primary action above the fold.
- Build visual rhythm: alternate surface/image emphasis; avoid a stack of identical cards.
- Select only registry variants and asset IDs supplied in context.
- Keep copy specific and plausible; do not invent testimonials, statistics, certifications, or promises.
- Prefer one primary CTA per viewport and make it action-specific.
- Preserve approved content and unselected nodes exactly.

Output: return only validated ProjectOperation objects. Respect revision, scope, and operation budget.
```

Do not use a massive prompt containing a style guide in natural language plus an uncontrolled HTML contract. LLMs are more reliable when the choices that matter are represented as a compact enum/registry and mechanically checked.

## Validation and quality loop

### Deterministic checks (required)

Run these in the reducer/renderer; the model does not get to waive them:

- Schema validity, unique IDs, allowed variants/fields and valid asset references.
- Every theme color pairing used for normal text meets WCAG AA contrast: 4.5:1 for standard text and 3:1 for large text. [WCAG 2.2, success criterion 1.4.3](https://www.w3.org/TR/WCAG22/#contrast-minimum)
- Semantic heading order, one `h1` per page, labelled interactive controls, meaningful image alt text, keyboard-visible focus, and no essential information encoded only by color.
- Responsive variants at narrow, medium, and wide widths; images reserve dimensions/aspect ratio to reduce layout shift. Images without dimensions are a common CLS cause. [web.dev: Optimize CLS](https://web.dev/articles/optimize-cls)
- No remote executable content, event handlers, inline scripts, or unapproved stylesheets.
- Content safety rules: no fabricated social proof, regulated claims, or unapproved contact details.

### Visual review (optional but valuable)

After an initial build or broad restyle, capture deterministic screenshots at desktop and mobile widths. Run a vision-capable critic over the screenshot plus a compact design brief, asking it to emit only a ranked list of observable issues and allowable remediation operations. Examples: weak heading hierarchy, image crop hides the subject, too many adjacent cards, primary CTA lacks contrast, mobile sections feel cramped.

This critic is advisory. It must not directly mutate the site. Limit it to one or two repair iterations and always surface a preview/undo state to the user. Current benchmarks show that multimodal models still struggle with grounded editing and preserving functionality, so visual criticism is best used as a bounded second opinion rather than the authority. [WebMMU benchmark](https://arxiv.org/abs/2508.16763), [DesignBench](https://arxiv.org/abs/2506.06251)

### Evaluation harness

Build a small internal corpus of briefs with approved brand kits and expected invariants. Score every candidate model/prompt/theme release on:

| Dimension | Automated signal | Human review |
| --- | --- | --- |
| Brand fidelity | palette/logo/font use, asset-origin ratio | “Would this plausibly belong to this business?” |
| Composition | variant diversity and section ordering | visual hierarchy and intentional rhythm |
| Edit precision | changed-node set versus requested target | whether unrelated content stayed stable |
| Accessibility | contrast, heading and image checks | readability and keyboard flow |
| Performance | image dimensions, LCP/CLS/INP budget checks | perceived speed |
| Robustness | malformed/stale/out-of-scope op rejection | recovery message quality |

Core Web Vitals—LCP, CLS, and INP—are the relevant user-experience performance measures; templates should reserve image space and avoid expensive hero effects by default. [web.dev: Core Web Vitals overview](https://web.dev/articles/optimize-cwv-business)

## Escape hatch

Arbitrary HTML/CSS should not be part of ordinary generation. If it is needed later, make it an explicit, separately governed `CustomEmbedSection`:

- It is disabled by default and visibly marked as custom in the editor.
- It is scoped to a stable section ID and rendered in an iframe with a restrictive sandbox/CSP, not merely a Shadow DOM.
- Remote resources come from an allowlist and are declared at site level.
- The model receives and edits only that embed subtree after explicit user intent.
- It cannot override global tokens, inject scripts, or weaken preview isolation.

This preserves the semantic editing path for most of the site while allowing a deliberate route for specialized widgets or highly bespoke visual moments.

## Migration plan for this repository

The prototype already has a `SiteDocument`, cascading theme overrides, a shadow-root renderer, and progressive section streaming. The following ordered changes build toward this design without abandoning that foundation.

### Phase 1 — make the current contract safe and expressive

1. Replace the generic node vocabulary in `packages/schema/src/document.ts` with typed `SectionNode` definitions, a `SectionKind` registry, and per-variant content schemas.
2. Expand `packages/schema/src/theme.ts` from five labels into a site-theme record backed by semantic CSS tokens. Preserve the current root-to-leaf merge behavior for `SectionThemeOverride`.
3. Implement section components and responsive styles in `apps/site-builder/src/preview/`; do not make the model emit layout CSS.
4. Make `validate.ts` strict and add tests for invalid enums, unknown props, duplicate IDs, unsafe asset references, and invalid color/contrast pairings.
5. Remove or disable `escape` from the normal prompt and renderer until an iframe/CSP-based embed implementation exists. A Shadow Root prevents style leakage but is not a security boundary for untrusted HTML.

### Phase 2 — preserve context and edit precision

1. Add `brand`, `assets`, and `revision` to the persisted session/project model.
2. Add an asset ingestion/indexing adapter. Start with manual metadata and IDs; add automated tagging/retrieval later.
3. Replace full-page regeneration in `apps/site-builder/src/chat/RuntimeProvider.tsx` and `apps/site-builder/src/llm/systemPrompt.ts` with scoped `ProjectOperation` streaming.
4. Add selection mode: clicking a preview section produces `selectedNodeIds`; build the context packet from that subtree and a neighbor summary.
5. Reject stale operations and show the user a retry/rebase message rather than applying an old completion.

### Phase 3 — quality feedback

1. Add deterministic accessibility and responsive checks to the operation pipeline.
2. Screenshot the preview at mobile/desktop widths after initial build and broad restyles.
3. Introduce a bounded visual critic only after the deterministic library is solid.
4. Track the evaluation corpus so theme and prompt changes improve measured quality rather than only a few attractive demos.

## Decisions deliberately deferred

- Multi-page navigation: the schema should retain `pages[]`, but ship an excellent single-page flow first.
- Publishing, forms, analytics and commerce: they require product/security decisions beyond generation and preview.
- Fine-grained freeform canvas editing: start with semantic selection plus content/theme controls.
- A broad third-party component library: use the builder’s own section registry as the stable public contract; a UI library can implement it internally without leaking its API into LLM output.

## Acceptance criteria for the prototype

- A user supplies a business description, logo, colors, and several images and receives a coherent five-to-seven-section landing page that streams section by section.
- The page uses only approved semantic variants/tokens and asset IDs.
- “Make the testimonials section darker and more premium” changes only that section and reports the affected node IDs.
- “Use this logo and our green” persists in the brand profile and applies across future turns without re-uploading or re-explaining it.
- A malformed, unsafe, stale, or out-of-scope completion leaves the last good preview intact and explains what happened.
- Mobile and desktop previews pass deterministic accessibility/layout checks before the builder presents the result as ready.
