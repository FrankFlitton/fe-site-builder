import {
  Bold,
  ImagePlus,
  Italic,
  MessageCircleMore,
  RotateCcw,
  Sparkles,
  Type,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { acceptPreviewMessage } from "@fe-site-builder/preview-runtime";
import type { AgenticArtifact, EditorCommand } from "@fe-site-builder/schema";
import type { SelectionMode } from "@/store/selectionStore";
import { DotWaveIllustration } from "@/components/DotWaveIllustration";
import { PreviewModeControls } from "@/components/PreviewModeControls";
import { Button } from "@/components/ui/button";
import { apiClient } from "@/api/client";
import { debounce } from "@/lib/debounce";
import { resizeImageToDataUrl } from "@/lib/image";
import { useEscapeDismiss } from "@/lib/useEscapeDismiss";
import { useAgenticDraftStore } from "@/store/agenticDraftStore";
import { useAgenticChangeHighlightStore } from "@/store/agenticChangeHighlightStore";
import { useAgenticReferenceStore } from "@/store/agenticReferenceStore";
import { useEscapeStackStore } from "@/store/escapeStackStore";
import {
  hexColor,
  nodeLabel,
  previewUrl,
  withEditorRevision,
  type SelectionItem,
} from "./agenticPreviewHelpers";

// Agentic pages commonly use full-bleed hero imagery, so allow a larger
// bound than the structured editor's MAX_SECTION_IMAGE_DIMENSION (960).
const MAX_AGENTIC_IMAGE_DIMENSION = 1600;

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
  /** Desktop workspace toolbar host; tests/fullscreen retain an inline toolbar. */
  toolbarHost?: HTMLElement | null;
  /** A route-pinned historical revision; omitted means follow the latest. */
  requestedVersion?: number;
  onViewedRevisionChange?: (version: number | undefined) => void;
};
/** Cross-origin, script-sandboxed projection of a promoted static revision. */
export function AgenticPreview({
  chatId,
  artifact,
  editing,
  onArtifactChange,
  mode,
  onToggleMode,
  isFullscreen,
  onToggleFullscreen,
  toolbarHost,
  requestedVersion,
  onViewedRevisionChange,
}: Props) {
  const container = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const scrollY = useRef(0);
  const [pageId, setPageId] = useState<string | undefined>(
    artifact?.revisions.at(-1)?.manifest.entryPageId,
  );
  const [selection, setSelection] = useState<string[]>([]);
  const [selectionItems, setSelectionItems] = useState<SelectionItem[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [editorError, setEditorError] = useState<string>();
  const [reloadKey, setReloadKey] = useState(0);
  const [pendingCommands, setPendingCommands] = useState<EditorCommand[]>([]);
  const [viewedRevision, setViewedRevision] = useState<number | undefined>(
    artifact?.activeRevision,
  );
  useEffect(() => {
    if (requestedVersion === undefined) return;
    if (artifact?.revisions.some((item) => item.revision === requestedVersion)) {
      setViewedRevision(requestedVersion);
    }
  }, [artifact, requestedVersion]);
  // While the agent is generating, watch its staging directory directly
  // instead of the last-promoted revision — agenticDraftStore is updated by
  // RuntimeProvider as the run progresses.
  const draft = useAgenticDraftStore((state) =>
    chatId ? state.byChat[chatId] : undefined,
  );
  const draftActive = draft?.active ?? false;
  const draftReloadKey = draft?.reloadKey ?? 0;
  // At stream completion the staging directory has been atomically moved to
  // a versioned revision. Keep the draft iframe mounted until that revision
  // arrives in React state, so the panel never falls through to its empty
  // placeholder during the handoff.
  const awaitingPromotedRevision = draft?.promotedRevision;
  // Manual editor commands create the same kind of atomic revision as an
  // agent run. Keep an explicit handoff marker because the general
  // "follow latest" behavior deliberately avoids pulling a viewer away from
  // an older revision, whereas a successful save must advance this editor.
  const [awaitingEditorRevision, setAwaitingEditorRevision] =
    useState<number>();
  useEffect(() => {
    if (!awaitingPromotedRevision || !chatId) return;
    const promoted = artifact?.revisions.find(
      (item) => item.revision === awaitingPromotedRevision,
    );
    if (!promoted) return;
    // A completed generation should advance from its focused draft to the
    // new version, including the entry page when this is the first revision.
    setViewedRevision(promoted.revision);
    setPageId(promoted.manifest.entryPageId);
    useAgenticDraftStore.getState().clearPromotedRevision(chatId);
  }, [artifact, awaitingPromotedRevision, chatId]);
  useEffect(() => {
    if (
      !awaitingEditorRevision ||
      !artifact?.revisions.some(
        (item) => item.revision === awaitingEditorRevision,
      )
    )
      return;
    setViewedRevision(awaitingEditorRevision);
    setAwaitingEditorRevision(undefined);
  }, [artifact, awaitingEditorRevision]);
  // Once a new revision is promoted, follow it into view — but only for a
  // viewer who was already on the latest one. Someone deliberately browsing
  // an older revision shouldn't get yanked away mid-review.
  const previousActiveRevision = useRef(artifact?.activeRevision);
  useEffect(() => {
    setViewedRevision((current) =>
      current === previousActiveRevision.current
        ? artifact?.activeRevision
        : current,
    );
    previousActiveRevision.current = artifact?.activeRevision;
  }, [artifact?.activeRevision]);
  const revision = viewedRevision;
  const isLatest = revision === artifact?.activeRevision;
  const page = artifact?.revisions
    .find((item) => item.revision === revision)
    ?.manifest.pages.find((item) => item.id === pageId);
  const src = useMemo(() => {
    if (!chatId || !revision || !page) return undefined;
    return `${previewUrl(chatId, revision, page.id)}?reload=${reloadKey}`;
  }, [chatId, page, reloadKey, revision]);
  // Metadata determines the available controls and anchors the toolbar to
  // the clicked element. Keep a useful fallback for older cached previews.
  const primaryItem: SelectionItem | undefined =
    selectionItems[0] ??
    (selection[0]
      ? {
          id: selection[0],
          label: "Selected element",
          tagName: "element",
          textEditable: false,
        }
      : undefined);
  const selectionIsTextEditable =
    selection.length === 1 && primaryItem?.textEditable;
  const renderToolbar = (children: React.ReactNode) => {
    const toolbar = (
      <div className="flex w-full min-w-0 items-center justify-between gap-3 px-1 text-xs text-muted-foreground">
        {children}
      </div>
    );
    return toolbarHost && !isFullscreen ? (
      createPortal(toolbar, toolbarHost)
    ) : (
      <div className="mb-2">{toolbar}</div>
    );
  };

  const postToPreview = (message: Record<string, unknown>) =>
    frame.current?.contentWindow?.postMessage(message, "*");
  const clearEditorSelection = () => {
    setSelection([]);
    setSelectionItems([]);
    postToPreview({ type: "sitebuilder:clear-selection" });
  };
  const stageCommand = (
    command: EditorCommand,
    restoreScrollY = scrollY.current,
  ) => {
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
  // `<input type="color">`'s onChange (really the native "input" event) fires
  // continuously while the picker is dragged — staging a command per tick
  // would flood pendingCommands with near-duplicate "set-style" entries and
  // inflate the Save count absurdly. Debounce just the staging; postToPreview
  // below stays immediate so the preview itself still tracks the drag live.
  const stageCommandRef = useRef(stageCommand);
  stageCommandRef.current = stageCommand;
  const debouncedStageStyle = useRef(
    debounce((command: EditorCommand, restoreScrollY: number) => stageCommandRef.current(command, restoreScrollY), 66),
  ).current;
  const saveDraft = async () => {
    if (!chatId || !revision || !page || !pendingCommands.length || !isLatest)
      return;
    setIsSaving(true);
    setEditorError(undefined);
    try {
      const promoted = await apiClient.commands(
        chatId,
        revision,
        page.id,
        pendingCommands,
      );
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
      setEditorError(
        error instanceof Error ? error.message : "Could not save the edit.",
      );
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
        postToPreview({
          type: "sitebuilder:restore-scroll",
          y: scrollY.current,
        });
        postToPreview({ type: "sitebuilder:set-edit-mode", active: editing });
        if (chatId && revision) {
          const ids = useAgenticChangeHighlightStore
            .getState()
            .consume(chatId, revision, message.pageId);
          if (ids.length) postToPreview({ type: "sitebuilder:highlight-changed", ids });
        }
        return;
      }
      if (message.type === "sitebuilder:scroll") {
        scrollY.current = message.y;
        return;
      }
      if (message.type === "sitebuilder:move") {
        stageCommand(
          {
            type: "move",
            ids: message.ids,
            targetId: message.targetId,
            position: message.position,
          },
          message.scrollY,
        );
        return;
      }
      if (message.type === "sitebuilder:edit-html") {
        stageCommand(
          { type: "set-html", id: message.id, html: message.html },
          message.scrollY,
        );
        return;
      }
      if (message.type === "sitebuilder:select") {
        setSelection(message.ids);
        setSelectionItems(message.items ?? []);
      }
      if (message.type === "sitebuilder:navigate") setPageId(message.pageId);
      if (message.type === "sitebuilder:form-submit")
        window.alert(`Demo form submitted: ${message.formId}`);
      // The iframe only sends this when it had nothing local left to
      // dismiss (see preview-runtime's onKeyDown) — otherwise a native
      // Escape keydown there never reaches this window's listener at all.
      if (message.type === "sitebuilder:escape")
        useEscapeStackStore.getState().dismissTop();
    };
    window.addEventListener("message", listener);
    return () => window.removeEventListener("message", listener);
  });

  useEscapeDismiss(selection.length > 0, clearEditorSelection);

  useEffect(() => {
    if (!editing) clearEditorSelection();
    postToPreview({ type: "sitebuilder:set-edit-mode", active: editing });
  }, [editing]);

  const replaceImage = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || selection.length !== 1) return;
    try {
      const src = await resizeImageToDataUrl(file, MAX_AGENTIC_IMAGE_DIMENSION);
      postToPreview({ type: "sitebuilder:set-image", id: selection[0], src });
      stageCommand({ type: "set-image", id: selection[0], src });
    } catch (error) {
      setEditorError(
        error instanceof Error ? error.message : "Could not replace image.",
      );
    }
  };

  const askAssistant = () => {
    if (pendingCommands.length) {
      setEditorError(
        "Save your local edits before asking AI to change this page.",
      );
      return;
    }
    if (!page || !selectionItems.length) return;
    useAgenticReferenceStore.getState().setReference({
      pageId: page.id,
      pageTitle: page.title,
      elements: selectionItems.map((item) => ({
        id: item.id,
        label: nodeLabel(item),
        tagName: item.tagName,
      })),
    });
  };

  const toolbarPosition = useMemo(() => {
    if (!primaryItem || !frame.current || !container.current) return undefined;
    if (!primaryItem.rect) return { left: 12, top: 48 };
    const frameRect = frame.current.getBoundingClientRect();
    const containerRect = container.current.getBoundingClientRect();
    const left = Math.max(
      8,
      frameRect.left - containerRect.left + primaryItem.rect.left,
    );
    const selectionTop =
      frameRect.top - containerRect.top + primaryItem.rect.top;
    return { left, top: Math.max(8, selectionTop - 52) };
  }, [primaryItem, selectionItems.length]);

  if (draftActive && chatId) {
    // No committed manifest to resolve a page title or list from yet — the
    // server falls back to the draft manifest's entryPageId on an empty path.
    const draftSrc = `${previewUrl(chatId, "draft")}?reload=${draftReloadKey}`;
    return (
      <div className="relative flex min-h-0 flex-1 flex-col bg-background">
        {renderToolbar(
          <>
            <span className="flex min-w-0 items-center gap-2">
              <span className="size-2 shrink-0 animate-pulse rounded-full bg-emerald-500" />
              <span className="min-w-0 truncate">
                <span className="font-medium text-foreground">Generating…</span>{" "}
                the preview updates as the agent writes each file
              </span>
            </span>
            {onToggleFullscreen && (
              <span className="flex shrink-0 items-center gap-1">
                <PreviewModeControls
                  mode={mode ?? "off"}
                  onToggleMode={onToggleMode!}
                  isFullscreen={!!isFullscreen}
                  onToggleFullscreen={onToggleFullscreen}
                />
              </span>
            )}
          </>,
        )}
        <iframe
          src={draftSrc}
          title="Agentic preview: generating"
          sandbox="allow-scripts allow-forms"
          className="min-h-[480px] w-full flex-1 border-0 bg-white"
        />
      </div>
    );
  }

  if (!src || !page)
    return (
      <div className="flex min-h-0 flex-1 flex-col bg-background">
        {renderToolbar(
          <>
            <span className="text-sm font-medium text-foreground">
              {artifact?.revisions.at(-1)?.manifest.name ?? "New site"}
            </span>
            {onToggleFullscreen && (
              <span className="flex shrink-0 items-center gap-1">
                <PreviewModeControls
                  mode={mode ?? "off"}
                  onToggleMode={onToggleMode!}
                  isFullscreen={!!isFullscreen}
                  onToggleFullscreen={onToggleFullscreen}
                />
              </span>
            )}
          </>,
        )}
        <div className="relative grid flex-1 place-items-center overflow-hidden p-8 text-center">
          <DotWaveIllustration className="absolute inset-0" />
          <div className="relative flex flex-col items-center gap-3">
            <div className="flex size-10 items-center justify-center rounded border border-border bg-background">
              <Sparkles className="size-4 text-foreground" />
            </div>
            <p className="max-w-xs text-sm text-muted-foreground bg-background p-2 pb-3">
              Agentic generation will appear here after the API promotes its
              first revision.
            </p>
          </div>
        </div>
      </div>
    );
  const sortedRevisions = [...(artifact?.revisions ?? [])].sort(
    (a, b) => b.revision - a.revision,
  );
  return (
    <div
      ref={container}
      className="relative flex min-h-0 flex-1 flex-col bg-background"
    >
      {renderToolbar(
        <>
          <span className="flex min-w-0 items-center gap-2">
            <span className="min-w-0 truncate">
              <span className="font-medium text-foreground">
                Editing {page.title}
              </span>{" "}
              · select blocks, then drag them to reflow the page
            </span>
            {sortedRevisions.length > 1 && (
              <label className="flex shrink-0 items-center gap-1">
                <span className="sr-only">Preview version</span>
                <select
                  aria-label="Preview version"
                  value={revision}
                  onChange={(event) => {
                    const nextVersion = Number(event.target.value);
                    setViewedRevision(nextVersion);
                    onViewedRevisionChange?.(
                      nextVersion === artifact?.activeRevision ? undefined : nextVersion,
                    );
                    clearEditorSelection();
                  }}
                  className="rounded border border-border bg-background px-1.5 py-0.5 text-xs text-foreground"
                >
                  {sortedRevisions.map((item) => (
                    <option key={item.revision} value={item.revision}>
                      v{item.revision}
                      {item.revision === artifact?.activeRevision
                        ? " (latest)"
                        : ""}{" "}
                      · {item.source} ·{" "}
                      {new Date(item.createdAt).toLocaleTimeString([], {
                        hour: "numeric",
                        minute: "2-digit",
                      })}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </span>
          <span className="flex shrink-0 items-center gap-1">
            {pendingCommands.length > 0 && (
              <Button
                type="button"
                variant="default"
                size="sm"
                className="h-7 px-2 text-xs"
                disabled={isSaving || !isLatest || !editing}
                onClick={() => void saveDraft()}
              >
                Save {pendingCommands.length}
              </Button>
            )}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 gap-1 px-2 text-xs"
              disabled={isSaving}
              onClick={() => {
                setPendingCommands([]);
                setReloadKey((value) => value + 1);
              }}
            >
              <RotateCcw className="size-3" />{" "}
              {pendingCommands.length ? "Discard" : "Reload"}
            </Button>
            {onToggleFullscreen && (
              <>
                <span className="mx-1 h-4 w-px bg-border" aria-hidden="true" />
                <PreviewModeControls
                  mode={mode ?? "off"}
                  onToggleMode={onToggleMode!}
                  isFullscreen={!!isFullscreen}
                  onToggleFullscreen={onToggleFullscreen}
                />
              </>
            )}
          </span>
        </>,
      )}
      {!isLatest && (
        <div className="mb-2 flex items-center justify-between gap-3 rounded-md border border-border bg-muted px-2 py-1.5 text-xs text-muted-foreground">
          <span>
            Viewing v{revision} (read-only). Switch to the latest version to
            make edits.
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-6 px-2 text-xs"
            onClick={() => {
              setViewedRevision(artifact?.activeRevision);
              onViewedRevisionChange?.(undefined);
              clearEditorSelection();
            }}
          >
            Back to latest
          </Button>
        </div>
      )}
      {selection.length > 0 && toolbarPosition && (
        <div
          role="toolbar"
          aria-label="Edit selected elements"
          className="absolute z-20 flex w-fit max-w-[min(42rem,calc(100%_-_1rem))] flex-nowrap items-center gap-1 overflow-x-auto rounded-lg border border-border bg-background p-1 shadow-lg"
          style={toolbarPosition}
        >
          {selectionIsTextEditable && (
            <>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 gap-1 px-2 text-xs"
                disabled={isSaving || !isLatest}
                onClick={() =>
                  postToPreview({
                    type: "sitebuilder:begin-edit",
                    id: primaryItem!.id,
                  })
                }
              >
                <Type className="size-3" /> Edit
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-7"
                disabled={isSaving || !isLatest}
                aria-label="Bold selected text"
                title="Bold selected text"
                onClick={() =>
                  postToPreview({
                    type: "sitebuilder:format-text",
                    command: "bold",
                  })
                }
              >
                <Bold className="size-3" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-7"
                disabled={isSaving || !isLatest}
                aria-label="Italicize selected text"
                title="Italicize selected text"
                onClick={() =>
                  postToPreview({
                    type: "sitebuilder:format-text",
                    command: "italic",
                  })
                }
              >
                <Italic className="size-3" />
              </Button>
            </>
          )}
          <label
            className="flex h-7 items-center gap-1 rounded px-1.5 text-xs text-muted-foreground"
            title="Text color"
          >
            Text{" "}
            <input
              aria-label="Selected text color"
              type="color"
              value={hexColor(primaryItem?.color, "#1f2937")}
              disabled={isSaving || !isLatest}
              onChange={(event) => {
                postToPreview({
                  type: "sitebuilder:apply-style",
                  ids: selection,
                  property: "color",
                  value: event.target.value,
                });
                debouncedStageStyle({
                  type: "set-style",
                  ids: selection,
                  property: "color",
                  value: event.target.value,
                }, scrollY.current);
              }}
              className="h-4 w-4 cursor-pointer border-0 bg-transparent p-0"
            />
          </label>
          <label
            className="flex h-7 items-center gap-1 rounded px-1.5 text-xs text-muted-foreground"
            title="Background color"
          >
            Bg{" "}
            <input
              aria-label="Selected background color"
              type="color"
              value={hexColor(primaryItem?.backgroundColor, "#ffffff")}
              disabled={isSaving || !isLatest}
              onChange={(event) => {
                postToPreview({
                  type: "sitebuilder:apply-style",
                  ids: selection,
                  property: "background-color",
                  value: event.target.value,
                });
                debouncedStageStyle({
                  type: "set-style",
                  ids: selection,
                  property: "background-color",
                  value: event.target.value,
                }, scrollY.current);
              }}
              className="h-4 w-4 cursor-pointer border-0 bg-transparent p-0"
            />
          </label>
          <label
            className="flex h-7 cursor-pointer items-center gap-1 rounded px-1.5 text-xs text-muted-foreground"
            title="Replace selected image"
          >
            <ImagePlus className="size-3" /> Image
            <input
              className="sr-only"
              aria-label="Replace selected image"
              type="file"
              accept="image/png,image/jpeg,image/gif,image/webp"
              disabled={selection.length !== 1 || isSaving || !isLatest}
              onChange={(event) => void replaceImage(event)}
            />
          </label>
          <Button
            type="button"
            variant="default"
            size="sm"
            className="h-7 gap-1 px-2 text-xs"
            disabled={isSaving || pendingCommands.length > 0}
            onClick={askAssistant}
          >
            <MessageCircleMore className="size-3" /> Ask AI
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-7"
            disabled={isSaving}
            aria-label="Clear selection"
            onClick={clearEditorSelection}
          >
            <X className="size-3" />
          </Button>
        </div>
      )}
      {editorError && (
        <div
          role="alert"
          className="absolute bottom-5 left-5 z-20 rounded-md bg-destructive px-3 py-2 text-xs text-destructive-foreground shadow-lg"
        >
          {editorError}
        </div>
      )}
      <iframe
        ref={frame}
        src={src}
        title={`Agentic preview: ${page.title}`}
        sandbox="allow-scripts allow-forms"
        className="min-h-[480px] w-full flex-1 border-0 bg-white"
      />
    </div>
  );
}
