import { load } from "cheerio";
import type { Element, ParentNode } from "domhandler";
import { BUILDER_ID_PATTERN, builderIdHash, EDITABLE_ELEMENT_SELECTOR } from "@fe-site-builder/schema";

function builderElementPath($: ReturnType<typeof load>, element: Element): string {
  const segments: string[] = [];
  let current: Element | undefined = element;
  while (current) {
    const tagName = current.tagName;
    const siblings = $(current).parent().children(tagName).toArray() as Element[];
    segments.unshift(`${tagName}:${siblings.indexOf(current)}`);
    const parent: ParentNode | null = current.parent;
    current = parent && "tagName" in parent ? parent as Element : undefined;
  }
  return segments.join("/");
}

/** Builder-owned decoration added after agent validation, never required from the agent. */
export function injectBuilderIds(html: string, pageId = "page"): string {
  const $ = load(html, { xmlMode: false });
  const used = new Set<string>();
  $("[data-builder-id]").each((_index, element) => {
    const id = $(element).attr("data-builder-id");
    if (!id || !BUILDER_ID_PATTERN.test(id) || used.has(id)) $(element).removeAttr("data-builder-id");
    else used.add(id);
  });
  $(EDITABLE_ELEMENT_SELECTOR).each((_index, element) => {
    const node = $(element);
    if (node.attr("data-builder-id")) return;
    const baseId = `builder-${builderIdHash(`${pageId}:${builderElementPath($, element)}`)}`;
    let id = baseId;
    let collision = 1;
    while (used.has(id)) id = `${baseId}-${collision++}`;
    used.add(id);
    node.attr("data-builder-id", id);
  });
  return $.html();
}

export function nodeByBuilderId($: ReturnType<typeof load>, id: string) {
  return $("[data-builder-id]").filter((_index, element) => $(element).attr("data-builder-id") === id).first();
}
