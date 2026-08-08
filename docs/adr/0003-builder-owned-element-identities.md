# ADR 0003: Builder-owned element identities

Agent-authored HTML needs stable element references for the visual editor, but
those references are builder infrastructure—not content the model should be
asked to create or preserve.

## Decision

The agent writes ordinary static HTML. Before a staging project is promoted,
the agentic engine decorates each page's eligible visible elements with opaque
`data-builder-id` values. Existing valid IDs are retained, while missing,
duplicated, or invalid values are replaced with new builder-generated IDs.

The editor persists commands against those IDs. IDs are therefore durable
within an editable revision and through normal editor revisions, but are not
part of the LLM contract. A later agent rewrite may replace an element and
receive a new ID; that is an intentional new element, rather than a fragile
attempt to infer identity from document position.

`data-builder-dropzone` is optional metadata. Containers with direct editable
children are also accepted as flow drop targets, allowing older or ordinary
HTML content columns to be rearranged without model-authored editor markup.

## Consequences

- The model prompt and self-validator no longer require `data-builder-id` or
  `data-builder-dropzone` attributes.
- Every promoted page remains editable, including pages the model authored
  without builder-specific markup.
- A filename plus XPath may help diagnose or reconcile a rewrite, but is not
  a command identity: sibling insertion and drag/drop change XPath values.
- If cross-rewrite identity reconciliation becomes necessary, it should be a
  builder-owned sidecar map using semantic fingerprints—not XPath as the
  primary key.
