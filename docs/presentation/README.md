# Portico — system overview

Portico is a conversational website builder: describe a site in chat, an LLM builds it, and it renders live in a sandboxed preview. It has two generation paths sharing one chat surface — a **structured** path (the model fills in a fixed section registry, streamed client-side) and an **agentic** path (a server-only Claude Agent SDK adapter edits a staged static HTML/CSS project, validated and atomically promoted to an immutable revision). See [`docs/adr/0002-dual-generation-architecture.md`](../adr/0002-dual-generation-architecture.md)
for why both exist.

This folder is a guided walkthrough of the system for review purposes, diagrams plus enough prose to read them without cross-referencing the codebase. For the *why* behind the big calls (agentic-over-structured as the default, builder-owned element identities, the validation/promotion boundary), see [`docs/design-note.md`](../design-note.md), the original draft this walkthrough expands on.

## Features

**Guided onboarding.** A short business-discovery flow captures your
business name, offerings, audience, and voice up front, so every generation
afterward is grounded in an approved brand profile instead of starting from
a blank prompt.

![Guided onboarding flow](../screenshots/onboarding.png)

**Campaign brief builder.** Starting from a specific promotion, seasonal
campaign, or event pre-fills a structured brief (campaign type, goal, offer,
audience, timing) that feeds directly into generation, instead of writing a
free-text prompt from scratch.

![Campaign brief builder](../screenshots/brief-builder.png)

**Click-to-reference visual editor.** Select any element in the live
preview and it's ready to hand off to the assistant — the toolbar offers
quick inline edits (text, color, image) and "Ask AI" attaches the element as
a removable chip on your next message, so the model edits exactly the node
you meant.

![Selecting an element and referencing it to the assistant](../screenshots/editor.png)

**Multi-select editing.** Shift/cmd-click to toggle individual elements, or
drag a marquee across several blocks at once — selection groups to the
right structural level automatically, so dragging over a card's heading and
button selects the card, not each child separately.

![Marquee-selecting multiple blocks at once](../screenshots/multi-select.png)

**Drag-and-drop reordering.** Reorder sections and blocks directly in the
preview; drop indicators show exactly where a block will land before you
release.

![Reordering a block by dragging it in the live preview](../screenshots/drag-and-drop.png)

**Queued messages.** Send a follow-up while the assistant is still working
and it queues behind the current run instead of getting lost or interrupting
it — useful for stacking up several refinements in a row.

![A follow-up message queued behind an in-progress generation](../screenshots/queued-messages.png)

**Real stock photography.** Generation searches Pexels for photos that
actually match the business and page — not placeholders — and credits them
automatically.

![A generated page using real, credited Pexels stock photography](../screenshots/stock-images.png)

## Contents

1. [Tech stack & key choices](./01-tech-stack.md) 
   What's used where, and why, organized by the same layers the architecture diagram uses.
2. [System architecture](./02-architecture.md) 
   The six layers (state, business context, agent surface, editor preview, editor, storage/db) and how they depend on each other.
3. [Agentic generation & draft streaming ](./03-agentic-generation-flow.md)  
   A chat turn on the agentic path: staging, SSE streaming, validation retry, atomic promotion.
4. [Structured generation & section streaming](./04-structured-generation-flow.md)
   A chat turn on the structured path: NDJSON streaming, incremental per-section parsing, the retry/additive correctness property.

## How to read the diagrams

Every diagram in this walkthrough uses the same icon convention, so a node's *kind* is recognizable at a glance across all of them:

| Icon | Meaning |
| --- | --- |
| 🧑 | Human actor |
| ⚛️ | React / UI component |
| 🧩 | Injected non-React browser script |
| 📦 | Client-side store |
| ⚙️ | Server service / logic |
| 🗄️ | Database |
| 🪣 | File / blob storage |
| ☁️ | Cloud / external API |

In the architecture diagram specifically, **thick numbered arrows are the generation procedure** (the actual request path, in order); **thin dashed arrows are side effects** — state reads, prerequisite writes, the postMessage channel, the manual-edit alternate path. Skim the numbers first to get the procedure, then the dashed lines for what happens alongside it.

Source `.mmd` files and rendered `.jpg`s live in [`docs/diagrams/`](../diagrams/), rendered with a personal`mermaid-diagram` Claude Code skill (mermaid → PNG via `mmdc` → JPG via `sips`) built while producing this walkthrough.
