# Immersive onboarding and floating-chat workspace

## Summary

Replace the narrow, embedded onboarding form with a full-screen guided discovery experience for new users. The assistant gathers business context conversationally, proposes inferred details, and presents an editable concise brief for approval before generating the first site. Afterward, make the preview the primary canvas and place chat in a floating dock that feels native to the workspace rather than structurally separate.

Visual direction: minimal product—quiet neutral surfaces, refined spacing, restrained depth, and subtle transitions.

## Key changes

- Introduce a dedicated full-screen onboarding route/state for incomplete shared Brand identity:
  - Center a focused assistant conversation over a calm, layered background.
  - Ask the current business-profile questions adaptively; use each answer to suggest related fields without overwriting explicit user input.
  - Show progress, Back, Skip, voice input, and an unobtrusive “finish later” path.
  - Keep the existing `BrandProfile` as the shared, persisted source of truth.

- Add a business-brief approval step before first generation:
  - Present editable cards for business name, offerings, audience, desired action, voice, and visual direction.
  - Include a compact “assistant inferred” marker on suggested values and preserve direct user edits as authoritative.
  - “Create my site” marks onboarding complete, saves the approved profile, and sends the initial generation request through the existing structured/agentic flow.
  - “Edit details” returns to the relevant discovery prompt; “continue later” exits without generating.

- Redesign the builder as a preview-first workspace:
  - Remove the permanently fixed chat column; let the preview occupy the full working canvas beneath a slim top utility bar.
  - Add a floating chat dock, initially anchored lower-left above the preview, with a translucent elevated surface, clear focus state, and visible generation activity.
  - Support minimize-to-launcher, expand/collapse, drag within the workspace bounds, and desktop resizing within sensible min/max dimensions.
  - Preserve chat history, composer, follow-up suggestions, and existing editing/select-mode behavior; the dock changes presentation only.
  - On small screens, replace drag/resize with a bottom-sheet-style dock so controls remain reachable and the preview stays usable.

- Add workspace navigation and re-entry affordances:
  - Keep the existing compact session rail and Brand identity route.
  - Add a “Business brief” action in the workspace that reopens the approved-profile editor without resetting site content.
  - For users with a completed shared profile who create another site, skip discovery and show a concise “create from your brand” starting state with an option to reopen setup.

- Build this with local React/Zustand UI state around the existing assistant-ui thread primitives; add a reusable floating-panel primitive rather than changing generation APIs or allowing generated HTML outside the existing paths.

## Test plan

- Unit-test onboarding state transitions: incomplete → discovery → approval → complete; skipped fields; edited inferred fields; and re-entry without profile loss.
- Test that approval triggers exactly one initial generation request and that incomplete/cancelled setup never does.
- Component-test dock behavior: open/minimized state, keyboard focus, resize/drag bounds, mobile bottom-sheet fallback, and preservation of messages/composer state.
- Regression-test structured and agentic preview editing/fullscreen behavior with the dock mounted, ensuring it neither intercepts canvas interactions outside its bounds nor changes generation/revision semantics.
- Validate accessibility: labelled controls, logical focus return on minimize/open, Escape behavior, reduced-motion handling, and usable keyboard navigation through onboarding and approval.

## Assumptions

- “Business context” remains the existing shared Brand identity, intentionally reused by future chats/sites.
- The first site is not generated until the user explicitly approves the concise brief.
- The current minimal visual system remains the foundation; no dark cinematic rebrand or generated visual assets are required.
- Existing optional profile fields, Brand identity editing, provider boundaries, and structured/agentic generation contracts remain unchanged.
