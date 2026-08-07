import { Fragment, type ReactNode } from "react";

/**
 * Deliberately tiny markdown renderer for generated page copy. It accepts
 * emphasis only, so content remains text rather than becoming an HTML surface.
 */
export function MarkdownLite({ children }: { children: string }): ReactNode {
  const parts = children.split(/(\*\*[^*]+\*\*|_[^_]+_)/g);
  return parts.map((part, index) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return <strong key={index}>{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith("_") && part.endsWith("_")) {
      return <em key={index}>{part.slice(1, -1)}</em>;
    }
    return <Fragment key={index}>{part}</Fragment>;
  });
}
