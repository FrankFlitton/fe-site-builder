# Design note: Agentic Website Builder

## Decision: a static-project agent, not a fixed template library

I chose an agentic static-site workflow. The user describes a site in chat; Claude works in a staged project of ordinary HTML and CSS. The builder previews that work and promotes it as an immutable revision. 

> The result is a real multi-page static site rather than a document that only the builder can render, and can be deployed to Vercel or Netlify without an application runtime.

**I initially explored a structured section registry.** That is a strong choice when predictability and constrained editing are the primary goals: it gives the renderer complete control over responsive layout and makes scoped changes easy to validate. For this time-boxed project, however, the cost is a narrow design vocabulary. Building enough high-quality templates, typography pairings, and component variants for expressive sites would have consumed the time I wanted to spend on the editing experience. It also makes every new
visual idea a schema and renderer change.

The agentic route instead uses a frontier model for what it is good at: composing a cohesive site, choosing a visual language, creating multi-page information architecture, and using custom images or absolute asset URLs without first extending an asset registry. The agent can create a bespoke layout and theme for each brief, rather than fitting it into a predefined section family.

## Generation and live preview

Each turn begins with a copy of the active project in a per-chat staging directory. The agent can only read, write, edit, glob, and search there; it has no shell, general web, or sub-agent access. The UI streams real status, narration, and file-edit activity, and previews the staged work while it is being made. After validation, the project is atomically promoted to a new, immutable revision and served from its own local origin.

This makes the preview a genuine artifact, not a mock. The model writes the same `manifest.json`, pages, styles, and assets that deployment uses. A manifest supplies page paths and titles, so navigation is generated rather than a hard-coded single-page limitation.

## Editing and selection

The builder, not the model, assigns opaque `data-builder-id` values to eligible DOM elements after validation. The injected preview runtime reports those identities to the React editor through a restricted `postMessage` protocol. This avoids fragile source-line references: a selection is a stable element identity even when the agent rewrites nearby markup.

Selected elements support direct editing—inline rich text, colour and image changes, and drag-and-drop reflow. Those operations become small, validated editor commands against selected IDs and are saved as a new revision. “Ask AI” carries selected element references into the next request, giving the agent a precise visual target while retaining the flexibility for an intentional local redesign.

## Reliability and boundaries

Every project is validated before promotion. Generated scripts, inline event handlers, frames, embeds, and unsafe files are rejected; the only executable code in a preview is builder-owned runtime code. Failed validation gets one bounded repair attempt. Optimistic concurrency prevents stale writes from overwriting a newer project, and cancellation discards staging work.

The key trade-off is deliberate: this local prototype adds a small Node adapter to keep provider credentials and file staging out of the browser. The artifact remains plain static HTML/CSS, so the complexity belongs to authoring, not to the site a customer publishes. 

With more time, I would add a thin auth and team roles system, ID-level diff enforcement for AI scoped edits, a broader set of deterministic direct-manipulation controls, richer design and business onboarding, social integration modules, and deployment export.
