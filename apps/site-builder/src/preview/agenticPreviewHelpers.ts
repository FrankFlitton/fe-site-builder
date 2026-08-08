import type { AgenticArtifact, PreviewRuntimeEvent } from "@fe-site-builder/schema";

export type SelectionItem = NonNullable<Extract<PreviewRuntimeEvent, { type: "sitebuilder:select" }>["items"]>[number];

export type DraftEventDetail = { chatId: string; promotedRevision?: number };

const previewOrigin = import.meta.env.VITE_PREVIEW_ORIGIN ?? "http://localhost:8788";

export function previewUrl(chatId: string, revision: number | "draft", pageId?: string): string {
  const host = new URL(previewOrigin);
  const suffix = pageId ? `/${encodeURIComponent(pageId)}` : "";
  if (host.hostname === "localhost") {
    return `${host.protocol}//${chatId}--${revision}.localhost${host.port ? `:${host.port}` : ""}${suffix}`;
  }
  return `${previewOrigin}/preview/${encodeURIComponent(chatId)}/${revision}/${pageId ? encodeURIComponent(pageId) : ""}`;
}

export function hexColor(value: string | undefined, fallback: string): string {
  const channels = value?.match(/^rgba?\((\d+),\s*(\d+),\s*(\d+)/i);
  if (!channels) return fallback;
  return `#${channels.slice(1).map((channel) => Number(channel).toString(16).padStart(2, "0")).join("")}`;
}

export function nodeLabel(item: SelectionItem): string {
  return item.label || item.tagName;
}

export function withEditorRevision(existing: AgenticArtifact | undefined, revision: AgenticArtifact["revisions"][number]): AgenticArtifact {
  return {
    activeRevision: revision.revision,
    revisions: [...(existing?.revisions ?? []).filter((item) => item.revision !== revision.revision), revision]
      .sort((left, right) => left.revision - right.revision),
  };
}
