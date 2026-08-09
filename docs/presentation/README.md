# Portico — system overview

Portico is a conversational website builder: describe a site in chat, an LLM builds it, and it renders live in a sandboxed preview. It has two generation paths sharing one chat surface — a **structured** path (the model fills in a fixed section registry, streamed client-side) and an **agentic** path (a server-only Claude Agent SDK adapter edits a staged static HTML/CSS project, validated and atomically promoted to an immutable revision). See [`docs/adr/0002-dual-generation-architecture.md`](../adr/0002-dual-generation-architecture.md)
for why both exist.

This folder is a guided walkthrough of the system for review purposes, diagrams plus enough prose to read them without cross-referencing the codebase. For the *why* behind the big calls (agentic-over-structured as the default, builder-owned element identities, the validation/promotion boundary), see [`docs/design-note.md`](../design-note.md), the original draft this walkthrough expands on.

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
