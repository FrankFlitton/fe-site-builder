import { isRecord } from "./internal/guards";

/** A chat may retain both representations so users can compare approaches. */
export type GenerationMode = "structured" | "agentic";

export type AgenticPage = {
  id: string;
  path: string;
  title: string;
  description?: string;
  file: `pages/${string}.html`;
};

/**
 * The only project metadata trusted by the preview server. Paths are always
 * relative to a promoted revision and are validated again on every read.
 */
export type AgenticManifest = {
  version: 1;
  name: string;
  pages: AgenticPage[];
  entryPageId: string;
  theme?: Record<string, string>;
};

export type AgenticRevision = {
  chatId: string;
  revision: number;
  manifest: AgenticManifest;
  hash: string;
  createdAt: string;
  source: "agent" | "editor" | "seed";
  /**
   * Element ids (per page id) an agent run actually changed, for a one-shot
   * "this changed" preview flash. Best-effort and not persisted — present
   * only on the live promotion event, absent on any later refetch.
   */
  changedElementIds?: Record<string, string[]>;
};

export type AgenticArtifact = {
  activeRevision: number;
  revisions: AgenticRevision[];
};

export type GenerationEvent =
  | { type: "status"; status: "running" | "complete" | "error"; label: string; detail?: string }
  | { type: "message"; text: string }
  | { type: "structured-section"; sectionId: string }
  | { type: "agentic-revision"; revision: AgenticRevision }
  | { type: "error"; message: string; recoverable: boolean };

export type PreviewRuntimeEvent =
  | { type: "sitebuilder:ready"; pageId: string }
  | {
    type: "sitebuilder:select";
    ids: string[];
    /** Friendly, display-only metadata for the editor chrome. */
    items?: Array<{
      id: string;
      label: string;
      tagName: string;
      textEditable: boolean;
      color?: string;
      backgroundColor?: string;
      rect?: { left: number; top: number; width: number; height: number };
    }>;
  }
  | { type: "sitebuilder:move"; ids: string[]; targetId: string; position: "before" | "after" | "inside"; scrollY?: number }
  | { type: "sitebuilder:edit-html"; id: string; html: string; scrollY?: number }
  | { type: "sitebuilder:scroll"; y: number }
  | { type: "sitebuilder:navigate"; pageId: string }
  | { type: "sitebuilder:form-submit"; formId: string; values: Record<string, string> }
  /** Escape pressed inside the iframe with nothing local left to dismiss — hand off to the parent's overlay stack. */
  | { type: "sitebuilder:escape" };

export type EditorCommand =
  | { type: "set-style"; ids: string[]; property: string; value: string }
  | { type: "move"; ids: string[]; targetId: string; position: "before" | "after" | "inside" }
  | { type: "set-html"; id: string; html: string }
  | { type: "set-image"; id: string; src: string; alt?: string }
  | { type: "set-freeform-position"; id: string; breakpoint: "desktop" | "tablet" | "mobile"; x: string; y: string; width?: string; height?: string };

function isSafeRelativeFile(value: unknown): value is `pages/${string}.html` {
  return typeof value === "string"
    && /^pages\/[A-Za-z0-9][A-Za-z0-9._-]*\.html$/.test(value)
    && !value.includes("..");
}

/** Runtime validation for untrusted manifests and API input. */
export function isAgenticManifest(value: unknown): value is AgenticManifest {
  if (!isRecord(value) || value.version !== 1 || typeof value.name !== "string" || !Array.isArray(value.pages)
    || typeof value.entryPageId !== "string") return false;
  if (!value.pages.length || !value.pages.every((page) => isRecord(page)
    && typeof page.id === "string" && typeof page.path === "string" && typeof page.title === "string"
    && (page.description === undefined || typeof page.description === "string") && isSafeRelativeFile(page.file))) return false;
  if (!value.pages.some((page) => isRecord(page) && page.id === value.entryPageId)) return false;
  if (value.theme !== undefined && (!isRecord(value.theme) || !Object.values(value.theme).every((token) => typeof token === "string"))) return false;
  return new Set(value.pages.map((page) => (page as AgenticPage).id)).size === value.pages.length;
}

export function isPreviewRuntimeEvent(value: unknown): value is PreviewRuntimeEvent {
  if (!isRecord(value) || typeof value.type !== "string") return false;
  switch (value.type) {
    case "sitebuilder:ready":
    case "sitebuilder:navigate": return typeof value.pageId === "string";
    case "sitebuilder:escape": return true;
    case "sitebuilder:select": return Array.isArray(value.ids) && value.ids.every((id) => typeof id === "string")
      && (value.items === undefined || (Array.isArray(value.items) && value.items.every((item) => isRecord(item)
        && typeof item.id === "string" && typeof item.label === "string" && typeof item.tagName === "string"
        && typeof item.textEditable === "boolean"
        && (item.color === undefined || typeof item.color === "string")
        && (item.backgroundColor === undefined || typeof item.backgroundColor === "string")
        && (item.rect === undefined || (isRecord(item.rect)
          && typeof item.rect.left === "number" && typeof item.rect.top === "number"
          && typeof item.rect.width === "number" && typeof item.rect.height === "number")))));
    case "sitebuilder:move": return Array.isArray(value.ids) && value.ids.every((id) => typeof id === "string")
      && typeof value.targetId === "string" && ["before", "after", "inside"].includes(value.position as string)
      && (value.scrollY === undefined || typeof value.scrollY === "number");
    case "sitebuilder:edit-html": return typeof value.id === "string" && typeof value.html === "string"
      && (value.scrollY === undefined || typeof value.scrollY === "number");
    case "sitebuilder:scroll": return typeof value.y === "number";
    case "sitebuilder:form-submit": return typeof value.formId === "string" && isRecord(value.values)
      && Object.values(value.values).every((entry) => typeof entry === "string");
    default: return false;
  }
}

/** Runtime validation for untrusted browser editor commands. */
export function isEditorCommand(value: unknown): value is EditorCommand {
  if (!isRecord(value) || typeof value.type !== "string") return false;
  switch (value.type) {
    case "set-style": return Array.isArray(value.ids) && value.ids.every((id) => typeof id === "string")
      && typeof value.property === "string" && typeof value.value === "string";
    case "move": return Array.isArray(value.ids) && value.ids.every((id) => typeof id === "string")
      && typeof value.targetId === "string" && ["before", "after", "inside"].includes(value.position as string);
    case "set-html": return typeof value.id === "string" && typeof value.html === "string";
    case "set-image": return typeof value.id === "string" && typeof value.src === "string"
      && (value.alt === undefined || typeof value.alt === "string");
    case "set-freeform-position": return typeof value.id === "string" && ["desktop", "tablet", "mobile"].includes(value.breakpoint as string)
      && typeof value.x === "string" && typeof value.y === "string"
      && (value.width === undefined || typeof value.width === "string") && (value.height === undefined || typeof value.height === "string");
    default: return false;
  }
}
