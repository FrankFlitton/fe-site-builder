import type { ContentImage, ContentListItem, ContentValue, SectionNode } from "./document";
import { getVariantDefinition, type VariantFieldSpec } from "./registry";
import { isLucideIconName } from "./icons";
import { isSectionThemeOverride } from "./theme";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isContentImage(value: unknown): value is ContentImage {
  if (!isRecord(value)) return false;
  if (typeof value.src !== "string" || typeof value.alt !== "string") return false;
  if (value.stockPhotoId !== undefined && typeof value.stockPhotoId !== "string") {
    return false;
  }
  // credit is best-effort attribution (see ContentImage) — an object with
  // the wrong/missing sub-fields shouldn't invalidate the whole image.
  if (value.credit !== undefined && !isRecord(value.credit)) return false;
  return true;
}

function isContentListItem(value: unknown): value is ContentListItem {
  if (!isRecord(value)) return false;
  const textFields = ["title", "description", "quote", "author", "role", "value", "label"] as const;
  return (
    textFields.every((key) => value[key] === undefined || typeof value[key] === "string") &&
    (value.image === undefined || isContentImage(value.image))
    && (value.icon === undefined || isLucideIconName(value.icon))
  );
}

function matchesFieldType(value: unknown, spec: VariantFieldSpec): boolean {
  switch (spec.type) {
    case "text":
    case "longtext":
      return typeof value === "string";
    case "image":
      return isContentImage(value);
    case "list":
      return Array.isArray(value) && value.every(isContentListItem);
    default:
      return false;
  }
}

/**
 * Structural + registry check for untrusted input (e.g. LLM output) before
 * it's trusted as a SectionNode: known kind/variant, every required field
 * present with the right shape, and no unknown content keys (extra keys are
 * silently-ignored waste at best, hallucinated structure at worst).
 */
export function isSectionNode(value: unknown): value is SectionNode {
  if (!isRecord(value)) return false;
  if (typeof value.id !== "string" || value.id.length === 0) return false;
  if (typeof value.kind !== "string" || typeof value.variant !== "string") return false;
  if (!isRecord(value.content)) return false;

  const definition = getVariantDefinition(value.kind as SectionNode["kind"], value.variant);
  if (!definition) return false;

  const content = value.content as Record<string, ContentValue>;
  for (const field of definition.fields) {
    const fieldValue = content[field.key];
    if (fieldValue === undefined) {
      if (field.required) return false;
      continue;
    }
    if (!matchesFieldType(fieldValue, field)) return false;
  }

  const allowedKeys = new Set(definition.fields.map((f) => f.key));
  if (!Object.keys(content).every((key) => allowedKeys.has(key))) return false;

  if (value.theme !== undefined && !isSectionThemeOverride(value.theme)) return false;

  return true;
}

export function isSectionNodeArray(value: unknown): value is SectionNode[] {
  return Array.isArray(value) && value.every(isSectionNode);
}

/** Checks id uniqueness across a set of sections — a valid-shaped node can still collide. */
export function hasUniqueIds(sections: SectionNode[]): boolean {
  const ids = new Set(sections.map((s) => s.id));
  return ids.size === sections.length;
}
