import type { SectionNode } from "@fe-site-builder/schema";

export interface RectLike {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export function rectIntersectionArea(a: RectLike, b: RectLike): number {
  const width = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
  const height = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
  return width * height;
}

/** Resolves a drag region to one section: the one with the greatest overlap. */
export function bestIntersectingSection(
  dragRect: RectLike,
  sections: SectionNode[],
  getRect: (section: SectionNode) => RectLike | undefined,
): SectionNode | undefined {
  let best: SectionNode | undefined;
  let area = 0;
  for (const section of sections) {
    const rect = getRect(section);
    if (!rect) continue;
    const nextArea = rectIntersectionArea(dragRect, rect);
    if (nextArea > area) {
      best = section;
      area = nextArea;
    }
  }
  return best;
}

export function sectionLabel(section: Pick<SectionNode, "kind" | "variant">): string {
  return `${section.kind.replaceAll("-", " ")} · ${section.variant.replaceAll("-", " ")}`;
}
