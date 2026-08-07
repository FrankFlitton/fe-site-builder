# Select Mode, Notion-style Quick Edits, and Brand Identity — Design

## Status and scope

**Design doc — not yet implemented.** This is a focused, near-term companion to
[`agentic-landing-page-builder-technical-design.md`](./agentic-landing-page-builder-technical-design.md),
which lays out the longer-term `SectionNode`/registry/asset-library vision. This
doc is scoped to what's needed next against the codebase **as it exists today**
(`SiteNode`/`type`, not the aspirational `SectionNode`/`kind` registry) and picks
up its Phase 2 item "Add selection mode" with the actual interaction design,
library choices, and data shapes.

Covers:

1. Select mode — click a section, or drag a rectangle, to target it.
2. A Notion-style floating overlay anchored to the selection with quick edits
   (theme swatches, inline bold/italic text editing) that don't need an LLM
   round-trip.
3. Routing a selection into the chat as an `assistant-ui` directive chip, so a
   typed follow-up can target just that node — enforced client-side, not by
   prompting alone.
4. A brand identity concept (seed color(s) + logo) that the quick-edit palette
   and the LLM's generations both draw from, editable on a new settings view.

## Why this shape

The take-home brief requires: *"The user can enter a selection mode and
select part of the rendered page — by clicking a section, or by clicking and
dragging a rectangle around a region — and then give an instruction that
edits only the selected part of the page. Edits outside the selection should
not happen."* Today's generation loop (`RuntimeProvider.tsx`) always
re-streams the whole page and trusts the model's "Editing rules" prompt
instructions to leave everything else alone — sufficient for whole-page
edits, but not a real guarantee for a *selected* edit. This doc's central
decision is to make the selected case a client-enforced guarantee instead of
a prompting convention.

## Research grounding

Checked against the actual installed code before writing this, not assumed:

- **Every node is already addressable.** `SiteRenderer.tsx`'s `NodeView`
  puts `id={node.id}` on every element it renders inside the shadow root
  (`apps/site-builder/src/preview/SiteRenderer.tsx`), for every node type —
  section, heading, text, button, image, container, and the escape-hatch
  wrapper. `shadowRoot.getElementById(id)` resolves any node today with no
  new plumbing. `packages/schema/src/factory.ts` already exports
  `findNode`/`walkNodes` to go from an id to the actual `SiteNode` in the
  tree.
- **Overlay positioning.** `@floating-ui/react-dom` and `@floating-ui/dom`
  are already transitive dependencies (pulled in by `radix-ui`'s Popper
  primitives), but the full `@floating-ui/react` — which adds virtual
  elements, `autoUpdate`, and interaction hooks like `useDismiss` — is not
  installed. Floating UI's virtual-element API is exactly a
  `{ getBoundingClientRect(): DOMRect }` object, which is what's needed to
  anchor a light-DOM overlay to a shadow-DOM element's live rect. Floating UI
  ships a documented fix for a Shadow DOM `offsetParent` platform bug
  (a `platform` polyfill option) — needs to be wired in, not just assumed
  away.
- **Composer integration.** The installed `@assistant-ui/react@0.15.8`
  exposes `unstable_useComposerInput()` (`{ value, setText, send, canSend }`)
  and `unstable_useMentionAdapter()` (directive formatter + `onInserted`) —
  confirmed directly in `node_modules/@assistant-ui/react/dist/unstable/*.d.ts`,
  not from docs alone. A non-`unstable_` `useComposerRuntime().setText()`
  may also exist at this version; confirm the exact stable-named API at
  implementation time and prefer it over the `unstable_` one if both work.
  `DirectiveText` renders `:type[label]{name=id}` syntax as a chip via a
  pluggable formatter — we're not locked into its default directive shape or
  types (`tool`/`user`/`file`); we define our own.
- **Rich text.** Nothing in `packages/schema` supports marks/spans —
  `props.text`/`props.label` are plain strings, rendered via
  `String(node.props?.text ?? "")`. There's no well-established tiny library
  for "turn a text-range selection into a bold/italic toggle" — that part is
  hand-rolled with the native `Selection`/`Range` API. `markdown-to-jsx` is a
  small, maintained library for the *render* half only.
- **Color.** No color-picker or color-math library is installed.
  `colord` is a tiny (~2KB), plugin-based library with `.tints()`,
  `.shades()`, `.tones()`, and a `harmonies` plugin — a good fit for turning
  1+ user-supplied brand hex codes into a small usable palette.

## Decisions

### 1. Color: enum swatches + a dynamic brand token, no per-node hex picker

The quick-edit overlay keeps using the existing theme enums (`palette`,
`appearance`, `density`, `radius`, `typography` — see
`packages/schema/src/theme.ts`) as swatch buttons. No new per-node color
field, no `react-colorful`-style arbitrary picker on every node.

Instead, `palette: "brand"` — which already exists — stops resolving to the
hardcoded purple in `preview-styles.ts` and starts resolving to a **brand
palette derived from user-supplied hex color(s)**, set once on a new
settings view (see Decision 3). This reuses a token that already exists
end-to-end (schema, renderer, system prompt) rather than inventing a
parallel "custom color" concept, and keeps the LLM's vocabulary and the
manual quick-edit vocabulary identical.

`generateBrandPalette(baseColors: string[])` (new, pure function, uses
`colord` + its `mix`/`harmonies` plugins) derives a small named set — e.g.
`{ accent, accentForeground, tint, shade }` — from the seed hex(es). Exact
field set to be finalized against what the renderer and prompt actually
need; start minimal and grow it rather than guessing a full design-token
system up front.

### 2. Selection scope is enforced client-side

When a follow-up targets a selected node, the request tells the model to
emit **only** the node(s) it's changing — reusing the existing
`{kind:"section", node}` stream-item shape from
`apps/site-builder/src/llm/parseSectionStream.ts`, which already supports
incremental per-node application (`RuntimeProvider.tsx` already does
`findIndex`-then-replace-or-push on section id as items stream in).

The only change needed in `RuntimeProvider.tsx`: for a scoped turn, seed the
working `sections` array from the **current** page state instead of
resetting to `[]` (which is what happens today for whole-page turns). The
model is asked to emit only the node(s) needed to satisfy the instruction;
whatever it doesn't re-emit simply isn't touched, because our own code never
clears it. This makes "edits outside the selection should not happen" a
structural property of the client code, not a hope that the model complied
with a prompt instruction — the model literally cannot affect a node it
never emits a stream item for.

### 3. Brand identity gets a real second view

A new `useBrandStore` (zustand, persisted like the existing stores):

```ts
interface BrandState {
  baseColors: string[];       // 1+ seed hex colors, e.g. ["#274D3C"]
  logo?: string;               // base64 data URL — fine for this FE-only demo
  companyName?: string;
  setBaseColors: (colors: string[]) => void;
  setLogo: (dataUrl: string | undefined) => void;
  setCompanyName: (name: string) => void;
}
```

A new `BrandSettings.tsx` view: native `<input type="color">` for the base
seed color(s) (no picker library needed for a deliberate settings action —
`react-colorful` would only earn its keep for a *frequent, inline* picking
UX, which this isn't), a `<input type="file">` → `FileReader.readAsDataURL()`
logo upload, and a live preview of the swatches `generateBrandPalette`
produces.

`App.tsx` gets a `view: "builder" | "brand"` toggle (plain local/zustand
state — not a router). This is a single-window local tool with no
deep-linking requirement; a router would be unjustified weight here, matching
this project's existing "don't add abstraction beyond what's needed"
approach elsewhere.

The brand object is "seeded into the chat": `RuntimeProvider`'s
request-building includes a compact brand context (seed colors, generated
palette, whether a logo exists) on every turn, similar to how it already
includes the current page's sections JSON — so the model knows brand
identity exists and doesn't need to invent its own colors, and can reference
the logo (e.g. via an `image` node) when relevant.

## Selection targeting

**Click.** Resolve the click target inside the shadow root — via the
event's `composedPath()[0]` (works across the shadow boundary) or
`shadowRoot.elementFromPoint(x, y)` — then walk up to the nearest ancestor
carrying an `id` (every rendered node has one). Resolve that id to a
`SiteNode` via the existing `findNode` helper.

**Drag rectangle.** Track `pointerdown`/`pointermove`/`pointerup` on the
preview panel (in light-DOM coordinates, which is also where the drawn
selection rectangle itself renders). On `pointerup`, compute the dragged
rect, then for every node currently in the tree, look up
`shadowRoot.getElementById(node.id)!.getBoundingClientRect()` and test for
intersection.

**v1 scope cut:** resolve a drag to the single best-matching top-level
section, not an arbitrary multi-node region. This keeps the "the model edits
one node" contract from Decision 2 simple. A drag spanning multiple sections
picks whichever one has the most overlap with the dragged rect. Extending to
genuine multi-node regions is a deliberate later step, not a v1 requirement
— the brief's "region" language is satisfied by rectangle-drag-to-a-section,
even if the initial resolution is single-node.

**Selection state.** A new, deliberately *not persisted* `useSelectionStore`
— `{ mode: "off" | "select"; selectedNodeId: string | null }` — with a
sidebar/toolbar toggle to enter/exit select mode, matching the brief's
explicit "enter a selection mode" framing.

## Notion-style overlay

`@floating-ui/react`'s `useFloating`, with:

- A **virtual reference element**: `{ getBoundingClientRect: () =>
shadowRoot.getElementById(selectedNodeId)!.getBoundingClientRect() }`.
- `whileElementsMounted: autoUpdate` so it repositions automatically on
  scroll/resize without manual event wiring.
- `shift()`/`flip()` middleware to keep it on-screen; `placement: "top"` to
  start, matching the "floats above the selected block" Notion-style feel
  the user asked for.
- The documented Shadow DOM `offsetParent` polyfill option, since the
  reference technically lives across a shadow boundary from the floating
  element.

Contents: the node's label/type, an **"Ask AI about this"** button (builds
the directive — see below — and hands off to the composer), theme swatches,
and a text-edit toggle for text-bearing nodes.

## Quick edits

**Theme swatches** — palette/appearance/etc. buttons that call the existing
`updateSite` store action directly. No LLM round-trip; instant, and
consistent with the same theme tokens the model itself uses.

**Text edit** — toggling a heading/text/button node into `contentEditable`
(or an overlaid `<textarea>` positioned over it) reveals a small floating
Bold/Italic toolbar. On selecting a text range, `window.getSelection()` /
`Range` gives the selected substring's offsets within the node's plain text;
Bold/Italic wraps (or unwraps, if already wrapped) that range with `**`/`_`
directly in the underlying string, committed via `updateSite` on blur. This
is hand-rolled — there's no good tiny library for this specific
selection-to-markdown-toggle operation, and the operation itself is small
and well-scoped enough that hand-rolling it is the right call rather than
pulling in a rich-text framework (ProseMirror/Tiptap/Lexical) for what's
fundamentally "bold a few words in a landing page heading."

**Rendering side:** a new small `MarkdownLite` component wraps
`markdown-to-jsx`, configured to allow only `strong`/`em` (everything else
renders as plain text) — used wherever `props.text`/`props.label` render
today in `SiteRenderer.tsx`. Existing plain-string content with no markdown
markers renders identically to today; this is additive, not breaking.

`systemPrompt.ts` gets a short addition telling the model it may use
`**bold**`/`_italic_` in text/label content when it helps emphasis — so
bold/italic isn't only available via manual editing, the LLM can use it too
once the render side understands it.

## Directive → composer → send → scoped patch

1. Directive format: our own compact shape reusing `DirectiveText`'s
   `:type[label]{name=id}` rendering syntax via a custom formatter — e.g.
   `:section[Hero]{id=hero}`.
2. "Ask AI about this" inserts that directive into the composer via its
   imperative text-setting API (`useComposerRuntime().setText()` or
   `unstable_useComposerInput().setText()` — confirm which is the intended
   stable surface at implementation time) followed by a space, then focuses
   the input so the user types their instruction right after the chip.
3. On send, `RuntimeProvider` parses any leading directive out of the
   outgoing message (a small regex matching the same shape `DirectiveText`
   expects) to recover the targeted node id.
4. If a directive was present, the turn runs in **scoped mode**: the request
   tells the model to modify only that node (and whatever new
   descendants/siblings it now needs) and return only the changed node(s);
   `RuntimeProvider` seeds `sections` from the current page instead of
   resetting to empty (Decision 2), so the guarantee holds regardless of
   what the model actually emits.
5. On render, the sent user message shows the directive as a chip via
   `DirectiveText` with our custom formatter, not raw `:section[...]`
   syntax.

## New dependencies

- `@floating-ui/react` — overlay positioning (virtual elements, `autoUpdate`,
  dismiss/focus interactions).
- `colord` (+ `mix` and `harmonies` plugins) — brand palette generation from
  seed hex color(s).
- `markdown-to-jsx` — constrained bold/italic rendering.

No color-picker dependency (native `<input type="color">` covers the
deliberate brand-settings action; enum swatches cover the frequent inline
quick-edit action).

## Phased delivery order

Recommended sequencing for a future implementation pass — each phase is
independently shippable and testable:

1. **Brand store + settings view + palette generation.** Self-contained, no
   selection-mode dependency. `useBrandStore`, `BrandSettings.tsx`,
   `generateBrandPalette` (colord), wire `palette: "brand"` to it in
   `SiteRenderer`/`preview-styles`, seed it into `RuntimeProvider`'s request
   context.
2. **Markdown-lite rendering + system-prompt update.** Small, backward
   compatible, unlocks LLM-authored bold/italic immediately, before any
   manual editing UI exists.
3. **Selection targeting + selection store + hit-testing utilities.**
   Foundational, no visible UI yet — pure logic first (easiest to unit
   test), then the click/drag event wiring.
4. **Notion-style overlay + theme-swatch quick edits.** First visible
   payoff; `@floating-ui/react` positioning plus the instant, no-round-trip
   theme edits.
5. **Text edit + bold/italic range toolbar.** Builds on phase 2's rendering
   support and phase 4's overlay.
6. **Directive/composer integration + client-side scoped-node patching.**
   Ties selection into the chat and closes the loop on the brief's core
   select-mode requirement.

## Verification approach

- **Unit tests** for every pure piece: rect-intersection hit testing,
  directive parse/format round-trip, the bold/italic range-toggle string
  function, `generateBrandPalette`.
- **jsdom component tests** where feasible, mocking `getBoundingClientRect`
  (jsdom has no layout engine, same constraint already worked around for the
  `ResizeObserver` polyfill in `src/test/setup.ts`).
- **Live browser verification** via the dev-browser workflow already used
  for every prior feature in this project: click-select, drag-select, a
  theme-swatch edit, a bold/italic edit, and a full "select a section → ask
  AI to edit only it → confirm the rest of the page is byte-for-byte
  unchanged" round trip against the real Ollama model.

## Open risks

- **`unstable_`-prefixed assistant-ui API surface.** Both the composer-text
  API and the mention/directive adapter are marked unstable in the installed
  version and could change on an upgrade. Pin the version or re-verify on
  any `@assistant-ui/react` bump.
- **v1 drag-rectangle resolves to one node, not a multi-node region** — a
  deliberate scope cut (see Selection targeting), not an oversight; worth
  saying explicitly if asked about it.
- **Floating UI's Shadow DOM `offsetParent` quirk** needs the documented
  polyfill wired in explicitly — it's an easy thing to silently skip and
  only notice as an intermittent positioning bug later.
