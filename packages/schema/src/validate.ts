import type { SiteNode } from "./document";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isThemeOverrideLike(value: unknown): boolean {
  return value === undefined || isRecord(value);
}

/** Structural check for untrusted input (e.g. LLM output) before it's trusted as a SiteNode. */
export function isSiteNode(value: unknown): value is SiteNode {
  if (!isRecord(value)) return false;
  if (typeof value.id !== "string" || typeof value.type !== "string") return false;
  if (value.props !== undefined && !isRecord(value.props)) return false;
  if (!isThemeOverrideLike(value.theme)) return false;
  if (value.escape !== undefined && !isRecord(value.escape)) return false;
  if (value.children !== undefined) {
    if (!Array.isArray(value.children)) return false;
    if (!value.children.every(isSiteNode)) return false;
  }
  return true;
}

export function isSiteNodeArray(value: unknown): value is SiteNode[] {
  return Array.isArray(value) && value.every(isSiteNode);
}
