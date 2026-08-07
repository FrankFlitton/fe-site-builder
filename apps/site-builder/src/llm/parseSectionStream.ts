import { isSectionNode, type BrandProfile, type SectionNode } from "@fe-site-builder/schema";

export type StreamItem =
  | { type: "brand"; profile: Partial<BrandProfile> }
  | { type: "section"; node: SectionNode }
  | { type: "message"; text: string; title?: string };

function isPartialBrandProfile(value: unknown): value is Partial<BrandProfile> {
  if (typeof value !== "object" || value === null) return false;
  const obj = value as Record<string, unknown>;
  const optionalString = (key: string) => obj[key] === undefined || typeof obj[key] === "string";
  if (!optionalString("name")) return false;
  if (!optionalString("industry")) return false;
  if (!optionalString("audience")) return false;
  if (!optionalString("positioning")) return false;
  if (!optionalString("voice")) return false;
  if (!optionalString("desiredAction")) return false;
  if (obj.styleSignals !== undefined) {
    if (!Array.isArray(obj.styleSignals) || !obj.styleSignals.every((s) => typeof s === "string")) {
      return false;
    }
  }
  if (obj.palette !== undefined) {
    if (typeof obj.palette !== "object" || obj.palette === null) return false;
    const palette = obj.palette as Record<string, unknown>;
    if (typeof palette.primary !== "string") return false;
  }
  return true;
}

function isStreamItem(value: unknown): value is StreamItem {
  if (typeof value !== "object" || value === null) return false;
  const obj = value as Record<string, unknown>;
  if (obj.type === "brand") return isPartialBrandProfile(obj.profile);
  if (obj.type === "section") return isSectionNode(obj.node);
  if (obj.type === "message") {
    if (typeof obj.text !== "string") return false;
    if (obj.title !== undefined && typeof obj.title !== "string") return false;
    return true;
  }
  return false;
}

/**
 * Scans `buffer` for the first complete top-level `{...}` object,
 * skipping any leading non-object content (whitespace, the enclosing
 * array's `[`/`,`, or stray text). Returns the parsed value and how many
 * characters of `buffer` it consumed, or null if no complete object is
 * present yet. Brace-depth tracking is string/escape-aware so braces
 * inside text content don't throw off the count — this is what lets a
 * section render the moment it finishes streaming, without waiting for
 * the whole response (or even the enclosing array) to close.
 */
export function extractNextJsonObject(
  buffer: string,
): { value: unknown; consumed: number } | null {
  let i = 0;
  while (i < buffer.length && buffer[i] !== "{") i++;
  if (i >= buffer.length) return null;

  const start = i;
  let depth = 0;
  let inString = false;
  let escaped = false;

  for (; i < buffer.length; i++) {
    const ch = buffer[i]!;
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') {
      inString = true;
      continue;
    }
    if (ch === "{") {
      depth++;
    } else if (ch === "}") {
      depth--;
      if (depth === 0) {
        const text = buffer.slice(start, i + 1);
        return { value: JSON.parse(text), consumed: i + 1 };
      }
    }
  }
  return null;
}

/** Extracts and validates the next brand/section/message item from a streaming buffer. */
export function extractNextStreamItem(
  buffer: string,
): { item: StreamItem; consumed: number } | null {
  const result = extractNextJsonObject(buffer);
  if (!result) return null;
  if (!isStreamItem(result.value)) {
    throw new Error(
      'Model response contained an object that was not a "brand", "section", or "message" item.',
    );
  }
  return { item: result.value, consumed: result.consumed };
}
