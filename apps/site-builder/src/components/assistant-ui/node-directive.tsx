import { Component } from "lucide-react";
import { unstable_defaultDirectiveFormatter } from "@assistant-ui/react";
import { createDirectiveText } from "./directive-text";

/**
 * Our one directive type: an "Ask AI"-referenced preview element, addressed
 * by its builder id (see packages/preview-runtime's data-builder-id). Uses
 * assistant-ui's own `:type[label]{name=id}` directive syntax
 * (unstable_defaultDirectiveFormatter) rather than a hand-rolled format, so
 * `DirectiveText`'s parser and this serializer can never drift apart.
 */
const NODE_DIRECTIVE_TYPE = "node";

export type NodeDirective = { id: string; label: string };

/** The icon both the live composer chip and the sent-message chip render, kept as one export so they can't drift. */
export const NodeReferenceIcon = Component;

/** `label`/`id` must not contain the directive's own delimiters, or parsing back would truncate early. */
export function sanitizeNodeDirective({ id, label }: NodeDirective): NodeDirective {
  return {
    id: id.replace(/[^A-Za-z0-9_-]/g, ""),
    label: label.replace(/[[\]{}\r\n]/g, " ").trim().slice(0, 72),
  };
}

/** Serializes one reference into `:node[label]{name=id}` text for the outgoing message. */
export function serializeNodeDirective(reference: NodeDirective): string {
  const safe = sanitizeNodeDirective(reference);
  if (!safe.id) return "";
  return unstable_defaultDirectiveFormatter.serialize({ type: NODE_DIRECTIVE_TYPE, id: safe.id, label: safe.label || safe.id });
}

/** `Text` message part component rendering `:node[...]` directives as chips, used for sent user messages. */
export const NodeDirectiveText = createDirectiveText(unstable_defaultDirectiveFormatter, {
  iconMap: { [NODE_DIRECTIVE_TYPE]: Component },
  fallbackIcon: Component,
});
