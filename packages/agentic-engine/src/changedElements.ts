import { load } from "cheerio";
import type { Element, ParentNode } from "domhandler";

/**
 * Own attributes + own direct text nodes only — deliberately excludes
 * descendant elements' content. Without that exclusion, any leaf-level
 * edit would make every ancestor's signature differ too, and the
 * collapse-to-topmost step below would always collapse to a single
 * outermost element (page-wide, useless highlight) instead of the actual
 * region that changed.
 */
function shallowSignature(element: Element): string {
  const attrs = Object.entries(element.attribs ?? {})
    .filter(([name]) => name !== "data-builder-id")
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([name, value]) => `${name}=${value}`)
    .join("|");
  // Whitespace-normalized so a full-file rewrite that only reformats
  // indentation doesn't register as a content change.
  const text = element.children
    .filter((child) => child.type === "text")
    .map((child) => ("data" in child ? child.data : ""))
    .join("")
    .replace(/\s+/g, " ")
    .trim();
  return `${attrs}\n${text}`;
}

function builderIdMap($: ReturnType<typeof load>): Map<string, Element> {
  const map = new Map<string, Element>();
  $("[data-builder-id]").each((_index, element) => {
    const id = $(element).attr("data-builder-id");
    if (id) map.set(id, element);
  });
  return map;
}

function hasChangedAncestor(element: Element, changed: Set<string>): boolean {
  let current: ParentNode | null = element.parent;
  while (current) {
    if ("tagName" in current) {
      const id = (current as Element).attribs?.["data-builder-id"];
      if (id && changed.has(id)) return true;
    }
    current = current.parent;
  }
  return false;
}

/**
 * Diffs two builder-id-decorated HTML documents (see builderIds.ts) and
 * returns the topmost element ids whose own content or attributes changed
 * between them — a shallow diff intended for a one-shot "this changed"
 * preview flash, not a structural patch/merge.
 *
 * Known, accepted limitation: builder ids are a deterministic hash of each
 * element's tag+sibling-index path (see docs/adr/0003), not stable across
 * sibling insertion or reorder — inserting a new element anywhere shifts
 * every later sibling's id, so those untouched siblings will appear
 * "changed" too. This is inherent to the existing id scheme, not something
 * this diff can or should work around.
 */
export function diffChangedElementIds(oldHtml: string, newHtml: string): string[] {
  const oldMap = builderIdMap(load(oldHtml, { xmlMode: false }));
  const $new = load(newHtml, { xmlMode: false });
  const newMap = builderIdMap($new);

  const changed = new Set<string>();
  for (const [id, element] of newMap) {
    const previous = oldMap.get(id);
    if (!previous || shallowSignature(element) !== shallowSignature(previous)) changed.add(id);
  }

  return [...changed].filter((id) => !hasChangedAncestor(newMap.get(id)!, changed));
}
