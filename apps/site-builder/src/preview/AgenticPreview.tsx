import { Bold, ImagePlus, Italic, MessageCircleMore, RotateCcw, Type, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { acceptPreviewMessage } from "@fe-site-builder/preview-runtime";
import type { AgenticArtifact, EditorCommand, PreviewRuntimeEvent } from "@fe-site-builder/schema";
import type { SelectionMode } from "@/store/selectionStore";
import { PreviewModeControls } from "@/components/PreviewModeControls";
import { Button } from "@/components/ui/button";
import { apiClient } from "@/api/client";
import emptyPreviewIllustration from "@/assets/empty-preview.png";

type Props = {
  chatId?: string;
  artifact?: AgenticArtifact;
  editing: boolean;
  onArtifactChange?: (artifact: AgenticArtifact) => void;
  // The mode-toggle/fullscreen controls are optional: this lets the merged
  // toolbar live inside AgenticPreview (so it stays visible across every
  // render branch, including in native fullscreen) without forcing every
  // caller — including tests — to wire them up.
  mode?: SelectionMode;
  onToggleMode?: () => void;
  isFullscreen?: boolean;
  onToggleFullscreen?: () => void;
};
type SelectionItem = NonNullable<Extract<PreviewRuntimeEvent, { type: "sitebuilder:select" }>["items"]>[number];

const previewOrigin = import.meta.env.VITE_PREVIEW_ORIGIN ?? "http://localhost:8788";

function previewUrl(chatId: string, revision: number | "draft", pageId?: string): string {
  const host = new URL(previewOrigin);
  const suffix = pageId ? `/${encodeURIComponent(pageId)}` : "";
  if (host.hostname === "localhost") {
    return `${host.protocol}//${chatId}--${revision}.localhost${host.port ? `:${host.port}` : ""}${suffix}`;
  }
  return `${previewOrigin}/preview/${encodeURIComponent(chatId)}/${revision}/${pageId ? encodeURIComponent(pageId) : ""}`;
}

type DraftEventDetail = { chatId: string; promotedRevision?: number };

function readImageAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error ?? new Error("Could not read image."));
    reader.onload = () => typeof reader.result === "string" ? resolve(reader.result) : reject(new Error("Could not read image."));
    reader.readAsDataURL(file);
  });
}

function hexColor(value: string | undefined, fallback: string): string {
  const channels = value?.match(/^rgba?\((\d+),\s*(\d+),\s*(\d+)/i);
  if (!channels) return fallback;
  return `#${channels.slice(1).map((channel) => Number(channel).toString(16).padStart(2, "0")).join("")}`;
}

function nodeLabel(item: SelectionItem): string {
  return item.label || item.tagName;
}

function withEditorRevision(existing: AgenticArtifact | undefined, revision: AgenticArtifact["revisions"][number]): AgenticArtifact {
  return {
    activeRevision: revision.revision,
    revisions: [...(existing?.revisions ?? []).filter((item) => item.revision !== revision.revision), revision]
      .sort((left, right) => left.revision - right.revision),
  };
}

/** Cross-origin, script-sandboxed projection of a promoted static revision. */
export function AgenticPreview({ chatId, artifact, editing, onArtifactChange, mode, onToggleMode, isFullscreen, onToggleFullscreen }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const scrollY = useRef(0);
  const [pageId, setPageId] = useState<string | undefined>(artifact?.revisions.at(-1)?.manifest.entryPageId);
  const [selection, setSelection] = useState<string[]>([]);
  const [selectionItems, setSelectionItems] = useState<SelectionItem[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [editorError, setEditorError] = useState<string>();
  const [reloadKey, setReloadKey] = useState(0);
  const [pendingCommands, setPendingCommands] = useState<EditorCommand[]>([]);
  const [viewedRevision, setViewedRevision] = useState<number | undefined>(artifact?.activeRevision);
  // While the agent is generating, watch its staging directory directly
  // instead of the last-promoted revision — see the "sitebuilder:agentic-*"
  // CustomEvents dispatched by RuntimeProvider as the run progresses.
  const [draftActive, setDraftActive] = useState(false);
  const [draftReloadKey, setDraftReloadKey] = useState(0);
  // At stream completion the staging directory has been atomically moved to
  // a versioned revision. Keep the draft iframe mounted until that revision
  // arrives in React state, so the panel never falls through to its empty
  // placeholder during the handoff.
  const [awaitingPromotedRevision, setAwaitingPromotedRevision] = useState<number>();
  // Manual editor commands create the same kind of atomic revision as an
  // agent run. Keep an explicit handoff marker because the general
  // "follow latest" behavior deliberately avoids pulling a viewer away from
  // an older revision, whereas a successful save must advance this editor.
  const [awaitingEditorRevision, setAwaitingEditorRevision] = useState<number>();
  useEffect(() => {
    const isThisChat = (detail: unknown): detail is DraftEventDetail =>
      typeof detail === "object" && detail !== null && "chatId" in detail && (detail as DraftEventDetail).chatId === chatId;
    const onStart = (event: Event) => {
      if (!isThisChat((event as CustomEvent).detail)) return;
      setDraftActive(true);
      setAwaitingPromotedRevision(undefined);
      setDraftReloadKey((value) => value + 1);
    };
    const onUpdate = (event: Event) => {
      if (!isThisChat((event as CustomEvent).detail)) return;
      setDraftReloadKey((value) => value + 1);
    };
    const onEnd = (event: Event) => {
      if (!isThisChat((event as CustomEvent).detail)) return;
      const detail = (event as CustomEvent<DraftEventDetail>).detail;
      if (Number.isSafeInteger(detail.promotedRevision) && detail.promotedRevision! > 0) {
        setAwaitingPromotedRevision(detail.promotedRevision);
      } else {
        setDraftActive(false);
      }
    };
    document.addEventListener("sitebuilder:agentic-generation-start", onStart);
    document.addEventListener("sitebuilder:agentic-draft-update", onUpdate);
    document.addEventListener("sitebuilder:agentic-generation-end", onEnd);
    return () => {
      document.removeEventListener("sitebuilder:agentic-generation-start", onStart);
      document.removeEventListener("sitebuilder:agentic-draft-update", onUpdate);
      document.removeEventListener("sitebuilder:agentic-generation-end", onEnd);
    };
  }, [chatId]);
  useEffect(() => {
    if (!awaitingPromotedRevision) return;
    const promoted = artifact?.revisions.find((item) => item.revision === awaitingPromotedRevision);
    if (!promoted) return;
    // A completed generation should advance from its focused draft to the
    // new version, including the entry page when this is the first revision.
    setViewedRevision(promoted.revision);
    setPageId(promoted.manifest.entryPageId);
    setDraftActive(false);
    setAwaitingPromotedRevision(undefined);
  }, [artifact, awaitingPromotedRevision]);
  useEffect(() => {
    if (!awaitingEditorRevision || !artifact?.revisions.some((item) => item.revision === awaitingEditorRevision)) return;
    setViewedRevision(awaitingEditorRevision);
    setAwaitingEditorRevision(undefined);
  }, [artifact, awaitingEditorRevision]);
  // Once a new revision is promoted, follow it into view — but only for a
  // viewer who was already on the latest one. Someone deliberately browsing
  // an older revision shouldn't get yanked away mid-review.
  const previousActiveRevision = useRef(artifact?.activeRevision);
  useEffect(() => {
    setViewedRevision((current) => (current === previousActiveRevision.current ? artifact?.activeRevision : current));
    previousActiveRevision.current = artifact?.activeRevision;
  }, [artifact?.activeRevision]);
  const revision = viewedRevision;
  const isLatest = revision === artifact?.activeRevision;
  const page = artifact?.revisions.find((item) => item.revision === revision)?.manifest.pages.find((item) => item.id === pageId);
  const src = useMemo(() => {
    if (!chatId || !revision || !page) return undefined;
    return `${previewUrl(chatId, revision, page.id)}?reload=${reloadKey}`;
  }, [chatId, page, reloadKey, revision]);
  // Metadata determines the available controls and anchors the toolbar to
  // the clicked element. Keep a useful fallback for older cached previews.
  const primaryItem: SelectionItem | undefined = selectionItems[0] ?? (selection[0]
    ? { id: selection[0], label: "Selected element", tagName: "element", textEditable: false }
    : undefined);
  const selectionIsTextEditable = selection.length === 1 && primaryItem?.textEditable;

  const postToPreview = (message: Record<string, unknown>) => frame.current?.contentWindow?.postMessage(message, "*");
  const clearEditorSelection = () => {
    setSelection([]);
    setSelectionItems([]);
    postToPreview({ type: "sitebuilder:clear-selection" });
  };
  const stageCommand = (command: EditorCommand, restoreScrollY = scrollY.current) => {
    if (!chatId || !revision || !page) return;
    if (!isLatest) {
      // Dragging already moved the node optimistically inside the iframe;
      // reload to discard it since this revision isn't the one being edited.
      setReloadKey((value) => value + 1);
      setEditorError("Switch to the latest version to make edits.");
      return;
    }
    scrollY.current = restoreScrollY;
    setEditorError(undefined);
    setPendingCommands((commands) => [...commands, command]);
  };
  const saveDraft = async () => {
    if (!chatId || !revision || !page || !pendingCommands.length || !isLatest) return;
    setIsSaving(true); setEditorError(undefined);
    try {
      const promoted = await apiClient.commands(chatId, revision, page.id, pendingCommands);
      // The command response arrives only after the server has validated and
      // atomically promoted its staging directory. It is the definitive new
      // revision; do not make a second fetch part of saving, because a
      // refresh race/failure used to reload the old iframe and visually undo
      // an otherwise persisted drag.
      onArtifactChange?.(withEditorRevision(artifact, promoted));
      setAwaitingEditorRevision(promoted.revision);
      setPendingCommands([]);
      setSelection([]);
      setSelectionItems([]);
    } catch (error) {
      // A failed drop left only a provisional visual move in the iframe.
      // Re-load the current revision so the preview precisely matches storage.
      setReloadKey((value) => value + 1);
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
        postToPreview({ type: "sitebuilder:restore-scroll", y: scrollY.current });
        postToPreview({ type: "sitebuilder:set-edit-mode", active: editing });
        return;
      }
      if (message.type === "sitebuilder:scroll") {
        scrollY.current = message.y;
        return;
      }
      if (message.type === "sitebuilder:move") {
        stageCommand({ type: "move", ids: message.ids, targetId: message.targetId, position: message.position }, message.scrollY);
        return;
      }
      if (message.type === "sitebuilder:edit-html") {
        stageCommand({ type: "set-html", id: message.id, html: message.html }, message.scrollY);
        return;
      }
      if (message.type === "sitebuilder:select") {
        setSelection(message.ids);
        setSelectionItems(message.items ?? []);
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

  useEffect(() => {
    if (!editing) clearEditorSelection();
    postToPreview({ type: "sitebuilder:set-edit-mode", active: editing });
  }, [editing]);

  const replaceImage = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || selection.length !== 1) return;
    try {
      const src = await readImageAsDataUrl(file);
      postToPreview({ type: "sitebuilder:set-image", id: selection[0], src });
      stageCommand({ type: "set-image", id: selection[0], src });
    } catch (error) {
      setEditorError(error instanceof Error ? error.message : "Could not replace image.");
    }
  };

  const askAssistant = () => {
    if (pendingCommands.length) {
      setEditorError("Save your local edits before asking AI to change this page.");
      return;
    }
    if (!page || !selectionItems.length) return;
    document.dispatchEvent(new CustomEvent("sitebuilder:agentic-reference", {
      detail: {
        pageId: page.id,
        pageTitle: page.title,
        elements: selectionItems.map((item) => ({ id: item.id, label: nodeLabel(item), tagName: item.tagName })),
      },
    }));
  };

  const toolbarPosition = useMemo(() => {
    if (!primaryItem || !frame.current || !container.current) return undefined;
    if (!primaryItem.rect) return { left: 12, top: 48 };
    const frameRect = frame.current.getBoundingClientRect();
    const containerRect = container.current.getBoundingClientRect();
    const left = Math.max(8, frameRect.left - containerRect.left + primaryItem.rect.left);
    const selectionTop = frameRect.top - containerRect.top + primaryItem.rect.top;
    return { left, top: Math.max(8, selectionTop - 52) };
  }, [primaryItem, selectionItems.length]);

  if (draftActive && chatId) {
    // No committed manifest to resolve a page title or list from yet — the
    // server falls back to the draft manifest's entryPageId on an empty path.
    const draftSrc = `${previewUrl(chatId, "draft")}?reload=${draftReloadKey}`;
    return <div className="relative flex min-h-0 flex-1 flex-col bg-muted/30 p-4">
      <div className="mb-2 flex items-center justify-between gap-3 px-1 text-xs text-muted-foreground">
        <span className="flex min-w-0 items-center gap-2">
          <span className="size-2 shrink-0 animate-pulse rounded-full bg-emerald-500" />
          <span className="min-w-0 truncate">
            <span className="font-medium text-foreground">Generating…</span> the preview updates as the agent writes each file
          </span>
        </span>
        {onToggleFullscreen && <span className="flex shrink-0 items-center gap-1">
          <PreviewModeControls mode={mode ?? "off"} onToggleMode={onToggleMode!} isFullscreen={!!isFullscreen} onToggleFullscreen={onToggleFullscreen} />
        </span>}
      </div>
      <iframe src={draftSrc} title="Agentic preview: generating" sandbox="allow-scripts allow-forms" className="min-h-[480px] w-full flex-1 border-0 bg-white shadow-sm" />
    </div>;
  }

  if (!src || !page) return <div className="flex min-h-0 flex-1 flex-col bg-muted/30 p-4">
    {onToggleFullscreen && <div className="mb-2 flex items-center justify-end gap-1 px-1">
      <PreviewModeControls mode={mode ?? "off"} onToggleMode={onToggleMode!} isFullscreen={!!isFullscreen} onToggleFullscreen={onToggleFullscreen} />
    </div>}
    <div className="grid flex-1 place-items-center p-8 text-center">
      <div className="flex w-full flex-col items-center gap-4">
        <img src={emptyPreviewIllustration} alt="" className="w-full" />
        <p className="text-sm text-muted-foreground">Agentic generation will appear here after the API promotes its first revision.</p>
      </div>
    </div>
  </div>;
  const sortedRevisions = [...(artifact?.revisions ?? [])].sort((a, b) => b.revision - a.revision);
  return <div ref={container} className="relative flex min-h-0 flex-1 flex-col bg-muted/30 p-4">
    <div className="mb-2 flex items-center justify-between gap-3 px-1 text-xs text-muted-foreground">
      <span className="flex min-w-0 items-center gap-2">
        <span className="min-w-0 truncate">
          <span className="font-medium text-foreground">Editing {page.title}</span> · select blocks, then drag them to reflow the page
        </span>
        {sortedRevisions.length > 1 && <label className="flex shrink-0 items-center gap-1">
          <span className="sr-only">Preview version</span>
          <select
            aria-label="Preview version"
            value={revision}
            onChange={(event) => { setViewedRevision(Number(event.target.value)); clearEditorSelection(); }}
            className="rounded border border-border bg-background px-1.5 py-0.5 text-xs text-foreground"
          >
            {sortedRevisions.map((item) => <option key={item.revision} value={item.revision}>
              v{item.revision}{item.revision === artifact?.activeRevision ? " (latest)" : ""} · {item.source} · {new Date(item.createdAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}
            </option>)}
          </select>
        </label>}
      </span>
      <span className="flex shrink-0 items-center gap-1">
        {pendingCommands.length > 0 && <Button type="button" variant="default" size="sm" className="h-7 px-2 text-xs" disabled={isSaving || !isLatest || !editing} onClick={() => void saveDraft()}>Save {pendingCommands.length}</Button>}
        <Button type="button" variant="ghost" size="sm" className="h-7 gap-1 px-2 text-xs" disabled={isSaving} onClick={() => { setPendingCommands([]); setReloadKey((value) => value + 1); }}>
          <RotateCcw className="size-3" /> {pendingCommands.length ? "Discard" : "Reload"}
        </Button>
        {onToggleFullscreen && <>
          <span className="mx-1 h-4 w-px bg-border" aria-hidden="true" />
          <PreviewModeControls mode={mode ?? "off"} onToggleMode={onToggleMode!} isFullscreen={!!isFullscreen} onToggleFullscreen={onToggleFullscreen} />
        </>}
      </span>
    </div>
    {!isLatest && <div className="mb-2 flex items-center justify-between gap-3 rounded-md border border-border bg-muted px-2 py-1.5 text-xs text-muted-foreground">
      <span>Viewing v{revision} (read-only). Switch to the latest version to make edits.</span>
      <Button type="button" variant="outline" size="sm" className="h-6 px-2 text-xs" onClick={() => { setViewedRevision(artifact?.activeRevision); clearEditorSelection(); }}>
        Back to latest
      </Button>
    </div>}
    {selection.length > 0 && toolbarPosition && <div
      role="toolbar"
      aria-label="Edit selected elements"
      className="absolute z-20 flex w-fit max-w-[min(42rem,calc(100%_-_1rem))] flex-wrap items-center gap-1 rounded-lg border border-border bg-background p-1 shadow-lg"
      style={toolbarPosition}
    >
      {selectionIsTextEditable && <>
        <Button type="button" variant="ghost" size="sm" className="h-7 gap-1 px-2 text-xs" disabled={isSaving || !isLatest} onClick={() => postToPreview({ type: "sitebuilder:begin-edit", id: primaryItem!.id })}>
          <Type className="size-3" /> Edit
        </Button>
        <Button type="button" variant="ghost" size="icon" className="size-7" disabled={isSaving || !isLatest} aria-label="Bold selected text" title="Bold selected text" onClick={() => postToPreview({ type: "sitebuilder:format-text", command: "bold" })}><Bold className="size-3" /></Button>
        <Button type="button" variant="ghost" size="icon" className="size-7" disabled={isSaving || !isLatest} aria-label="Italicize selected text" title="Italicize selected text" onClick={() => postToPreview({ type: "sitebuilder:format-text", command: "italic" })}><Italic className="size-3" /></Button>
      </>}
      <label className="flex h-7 items-center gap-1 rounded px-1.5 text-xs text-muted-foreground" title="Text color">
        Text <input aria-label="Selected text color" type="color" value={hexColor(primaryItem?.color, "#1f2937")} disabled={isSaving || !isLatest} onChange={(event) => { postToPreview({ type: "sitebuilder:apply-style", ids: selection, property: "color", value: event.target.value }); stageCommand({ type: "set-style", ids: selection, property: "color", value: event.target.value }); }} className="h-4 w-4 cursor-pointer border-0 bg-transparent p-0" />
      </label>
      <label className="flex h-7 items-center gap-1 rounded px-1.5 text-xs text-muted-foreground" title="Background color">
        Bg <input aria-label="Selected background color" type="color" value={hexColor(primaryItem?.backgroundColor, "#ffffff")} disabled={isSaving || !isLatest} onChange={(event) => { postToPreview({ type: "sitebuilder:apply-style", ids: selection, property: "background-color", value: event.target.value }); stageCommand({ type: "set-style", ids: selection, property: "background-color", value: event.target.value }); }} className="h-4 w-4 cursor-pointer border-0 bg-transparent p-0" />
      </label>
      <label className="flex h-7 cursor-pointer items-center gap-1 rounded px-1.5 text-xs text-muted-foreground" title="Replace selected image">
        <ImagePlus className="size-3" /> Image
        <input className="sr-only" aria-label="Replace selected image" type="file" accept="image/png,image/jpeg,image/gif,image/webp" disabled={selection.length !== 1 || isSaving || !isLatest} onChange={(event) => void replaceImage(event)} />
      </label>
      <Button type="button" variant="default" size="sm" className="h-7 gap-1 px-2 text-xs" disabled={isSaving || pendingCommands.length > 0} onClick={askAssistant}>
        <MessageCircleMore className="size-3" /> Ask AI
      </Button>
      <Button type="button" variant="ghost" size="icon" className="size-7" disabled={isSaving} aria-label="Clear selection" onClick={clearEditorSelection}><X className="size-3" /></Button>
    </div>}
    {editorError && <div role="alert" className="absolute bottom-5 left-5 z-20 rounded-md bg-destructive px-3 py-2 text-xs text-destructive-foreground shadow-lg">{editorError}</div>}
    <iframe ref={frame} src={src} title={`Agentic preview: ${page.title}`} sandbox="allow-scripts allow-forms" className="min-h-[480px] w-full flex-1 border-0 bg-white shadow-sm" />
  </div>;
}
