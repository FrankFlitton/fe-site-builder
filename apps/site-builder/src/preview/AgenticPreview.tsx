import { useEffect, useMemo, useRef, useState } from "react";
import { acceptPreviewMessage } from "@fe-site-builder/preview-runtime";
import type { AgenticArtifact, EditorCommand, PreviewRuntimeEvent } from "@fe-site-builder/schema";
import { apiClient } from "@/api/client";

type Props = { chatId?: string; artifact?: AgenticArtifact; onArtifactChange?: (artifact: AgenticArtifact) => void };

const previewOrigin = import.meta.env.VITE_PREVIEW_ORIGIN ?? "http://localhost:8788";

function previewUrl(chatId: string, revision: number, pageId: string): string {
  const host = new URL(previewOrigin);
  if (host.hostname === "localhost") {
    return `${host.protocol}//${chatId}--${revision}.localhost${host.port ? `:${host.port}` : ""}/${encodeURIComponent(pageId)}`;
  }
  return `${previewOrigin}/preview/${encodeURIComponent(chatId)}/${revision}/${encodeURIComponent(pageId)}`;
}

function readImageAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error ?? new Error("Could not read image."));
    reader.onload = () => typeof reader.result === "string" ? resolve(reader.result) : reject(new Error("Could not read image."));
    reader.readAsDataURL(file);
  });
}

/** Cross-origin, script-sandboxed projection of a promoted static revision. */
export function AgenticPreview({ chatId, artifact, onArtifactChange }: Props) {
  const frame = useRef<HTMLIFrameElement>(null);
  const scrollY = useRef(0);
  const [pageId, setPageId] = useState<string | undefined>(artifact?.revisions.at(-1)?.manifest.entryPageId);
  const [selection, setSelection] = useState<string[]>([]);
  const [targetId, setTargetId] = useState<string>();
  const [isSaving, setIsSaving] = useState(false);
  const [editorError, setEditorError] = useState<string>();
  const [reloadKey, setReloadKey] = useState(0);
  const revision = artifact?.activeRevision;
  const page = artifact?.revisions.find((item) => item.revision === revision)?.manifest.pages.find((item) => item.id === pageId);
  const src = useMemo(() => {
    if (!chatId || !revision || !page) return undefined;
    return `${previewUrl(chatId, revision, page.id)}?reload=${reloadKey}`;
  }, [chatId, page, reloadKey, revision]);
  const movableIds = selection.filter((id) => id !== targetId);
  const clearEditorSelection = () => {
    setSelection([]);
    setTargetId(undefined);
    frame.current?.contentWindow?.postMessage({ type: "sitebuilder:clear-selection" }, "*");
  };

  const applyCommand = async (command: EditorCommand, restoreScrollY = scrollY.current) => {
    if (!chatId || !revision || !page) return;
    setIsSaving(true); setEditorError(undefined);
    try {
      scrollY.current = restoreScrollY;
      await apiClient.command(chatId, revision, page.id, command);
      const remote = await apiClient.getChat(chatId);
      if (remote.agentic) onArtifactChange?.(remote.agentic);
      setSelection([]);
    } catch (error) {
      setEditorError(error instanceof Error ? error.message : "Could not save the edit.");
    } finally {
      setIsSaving(false);
    }
  };

  useEffect(() => {
    const listener = (event: MessageEvent) => {
      if (!frame.current) return;
      // A script-only sandbox has an opaque (`null`) origin. Source identity
      // and the strict runtime event validator provide the other two checks.
      const message = acceptPreviewMessage(event, frame.current, "null");
      if (!message) return;
      if (message.type === "sitebuilder:ready") {
        frame.current?.contentWindow?.postMessage({ type: "sitebuilder:restore-scroll", y: scrollY.current }, "*");
        return;
      }
      if (message.type === "sitebuilder:scroll") {
        scrollY.current = message.y;
        return;
      }
      if (message.type === "sitebuilder:move") {
        void applyCommand({ type: "move", ids: message.ids, targetId: message.targetId, position: message.position }, message.scrollY);
        return;
      }
      if (message.type === "sitebuilder:edit-html") {
        void applyCommand({ type: "set-html", id: message.id, html: message.html }, message.scrollY);
        return;
      }
      handleRuntimeEvent(message);
    };
    const handleRuntimeEvent = (message: PreviewRuntimeEvent) => {
      if (message.type === "sitebuilder:select") {
        setSelection(message.ids);
        if (!message.ids.length) setTargetId(undefined);
      }
      if (message.type === "sitebuilder:navigate") setPageId(message.pageId);
      if (message.type === "sitebuilder:form-submit") window.alert(`Demo form submitted: ${message.formId}`);
    };
    window.addEventListener("message", listener);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") clearEditorSelection();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("message", listener);
      window.removeEventListener("keydown", onKeyDown);
    };
  });

  const replaceImage = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || selection.length !== 1) return;
    try {
      await applyCommand({ type: "set-image", id: selection[0], src: await readImageAsDataUrl(file) });
    } catch (error) {
      setEditorError(error instanceof Error ? error.message : "Could not replace image.");
    }
  };

  if (!src || !page) return <div className="grid min-h-0 flex-1 place-items-center bg-muted/30 p-8 text-center text-sm text-muted-foreground">Agentic generation will appear here after the API promotes its first revision.</div>;
  return <div className="relative flex min-h-0 flex-1 flex-col bg-muted/30 p-4">
    <div className="mb-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
      <span>Editing {page.title}</span><span>Drag a selected block to reorder it. Double-click text to edit it in place.</span>
      {selection.length > 0 && <span>Selected: {selection.join(", ")}</span>}
    </div>
    <div className="mb-2 flex flex-wrap items-center gap-2 rounded-md border border-border bg-background/90 p-2 text-xs">
      <button type="button" disabled={!selection.length || isSaving} onClick={() => setTargetId(selection[0])} className="rounded border border-border px-2 py-1 disabled:opacity-50">Set move target</button>
      <button type="button" disabled={!selection.length || isSaving} onClick={clearEditorSelection} className="rounded border border-border px-2 py-1 disabled:opacity-50">Clear</button>
      <button type="button" disabled={isSaving} onClick={() => setReloadKey((value) => value + 1)} className="rounded border border-border px-2 py-1 disabled:opacity-50">Reload preview</button>
      <button type="button" disabled={!selection.length || isSaving} onClick={() => document.dispatchEvent(new CustomEvent("sitebuilder:agentic-reference", { detail: { pageId: page.id, pageTitle: page.title, ids: selection } }))} className="rounded border border-border px-2 py-1 disabled:opacity-50">Ask AI</button>
      <span className="text-muted-foreground">{targetId ? `Target: ${targetId}` : "Drag blocks directly, or use a target for exact placement."}</span>
      <button type="button" disabled={!targetId || !movableIds.length || isSaving} onClick={() => void applyCommand({ type: "move", ids: movableIds, targetId: targetId!, position: "before" })} className="rounded border border-border px-2 py-1 disabled:opacity-50">Before</button>
      <button type="button" disabled={!targetId || !movableIds.length || isSaving} onClick={() => void applyCommand({ type: "move", ids: movableIds, targetId: targetId!, position: "after" })} className="rounded border border-border px-2 py-1 disabled:opacity-50">After</button>
      <label className="flex items-center gap-1">Text <input aria-label="Selected text color" type="color" defaultValue="#111111" disabled={!selection.length || isSaving} onChange={(event) => void applyCommand({ type: "set-style", ids: selection, property: "color", value: event.target.value })} /></label>
      <label className="flex items-center gap-1">Surface <input aria-label="Selected surface color" type="color" defaultValue="#ffffff" disabled={!selection.length || isSaving} onChange={(event) => void applyCommand({ type: "set-style", ids: selection, property: "background-color", value: event.target.value })} /></label>
      <label className="flex items-center gap-1">Replace image <input aria-label="Replace selected image" type="file" accept="image/png,image/jpeg,image/gif,image/webp" disabled={selection.length !== 1 || isSaving} onChange={(event) => void replaceImage(event)} /></label>
      {editorError && <span className="text-destructive">{editorError}</span>}
    </div>
    <iframe ref={frame} src={src} title={`Agentic preview: ${page.title}`} sandbox="allow-scripts allow-forms" className="min-h-[480px] w-full flex-1 border-0 bg-white shadow-sm" />
  </div>;
}
