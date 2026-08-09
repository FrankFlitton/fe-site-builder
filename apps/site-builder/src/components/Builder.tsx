import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { type ContentImage, type SectionNode } from "@fe-site-builder/schema";
import { cn } from "@/lib/utils";
import { useSessionsStore, type Session } from "@/store/sessions";
import { useSelectionStore } from "@/store/selectionStore";
import { useChangeHighlightStore } from "@/store/changeHighlightStore";
import { RuntimeProvider } from "@/chat/RuntimeProvider";
import { Thread } from "@/components/assistant-ui/thread";
import { SiteRenderer } from "@/preview/SiteRenderer";
import { SECTION_CHANGE_HIGHLIGHT_MS } from "@/preview/preview-styles";
import { PreviewModeControls } from "@/components/PreviewModeControls";
import { SectionEditorOverlay } from "@/editor/SectionEditorOverlay";
import { bestIntersectingSection } from "@/editor/selection";
import { AgenticPreview } from "@/preview/AgenticPreview";
import { FloatingPanel } from "@/components/FloatingPanel";
import { useEscapeDismiss } from "@/lib/useEscapeDismiss";
import { sitePath } from "@/routes/sitePath";

export function Builder({ requestedVersion }: { requestedVersion?: number }) {
  const activeSession = useSessionsStore((state) =>
    state.activeSessionId ? state.sessions[state.activeSessionId] : undefined,
  );

  if (!activeSession) return null;
  return <BuilderContent activeSession={activeSession} requestedVersion={requestedVersion} />;
}

function BuilderContent({ activeSession, requestedVersion }: { activeSession: Session; requestedVersion?: number }) {
  const updateSite = useSessionsStore((state) => state.updateSite);
  const createSession = useSessionsStore((state) => state.createSession);
  const setAgenticArtifact = useSessionsStore((state) => state.setAgenticArtifact);
  const mode = useSelectionStore((state) => state.mode);
  const selectedSectionId = useSelectionStore((state) => state.selectedSectionId);
  const setMode = useSelectionStore((state) => state.setMode);
  const select = useSelectionStore((state) => state.select);
  const requestAssistantEdit = useSelectionStore((state) => state.requestAssistantEdit);
  const previewRef = useRef<HTMLDivElement | null>(null);
  const workspaceRef = useRef<HTMLDivElement | null>(null);
  const previewFullscreenRef = useRef<HTMLDivElement | null>(null);
  const shadowHostRef = useRef<HTMLDivElement | null>(null);
  const pointerStart = useRef<{ x: number; y: number } | null>(null);
  const [selectedRect, setSelectedRect] = useState<{ left: number; top: number; width: number; height: number } | null>(null);
  const [isPreviewFullscreen, setIsPreviewFullscreen] = useState(false);
  const [agenticToolbarHost, setAgenticToolbarHost] = useState<HTMLDivElement | null>(null);
  const navigate = useNavigate();

  const sections = activeSession.site.pages[0]?.sections ?? [];
  const generationMode = activeSession.generationMode ?? "structured";
  const selectedSection = sections.find((section) => section.id === selectedSectionId);

  const refreshSelectedRect = useCallback(() => {
    if (!selectedSectionId || !previewRef.current || !shadowHostRef.current?.shadowRoot) {
      setSelectedRect(null);
      return;
    }
    const element = shadowHostRef.current.shadowRoot.getElementById(selectedSectionId);
    if (!element) return;
    const rect = element.getBoundingClientRect();
    // The editor floats in the light DOM while the page scrolls beneath it,
    // so retain viewport coordinates rather than coordinates in the scrolling
    // panel's content space.
    setSelectedRect({ left: rect.left, top: rect.top, width: rect.width, height: rect.height });
  }, [selectedSectionId]);

  useEffect(() => {
    refreshSelectedRect();
    window.addEventListener("resize", refreshSelectedRect);
    return () => window.removeEventListener("resize", refreshSelectedRect);
  }, [refreshSelectedRect, activeSession.site]);

  useEffect(() => {
    const syncFullscreenState = () => {
      setIsPreviewFullscreen(document.fullscreenElement === previewFullscreenRef.current);
    };
    document.addEventListener("fullscreenchange", syncFullscreenState);
    return () => document.removeEventListener("fullscreenchange", syncFullscreenState);
  }, []);

  useEscapeDismiss(isPreviewFullscreen, () => void document.exitFullscreen());

  // The store's DOM lookup must happen after commit, not at the callback
  // call site in runGeneration — a brand-new section's <section> node
  // doesn't exist in the shadow root until React has rendered it.
  const highlightVersion = useChangeHighlightStore((state) => state.version);
  const highlightTimeouts = useRef<Map<string, ReturnType<typeof window.setTimeout>>>(new Map());
  useEffect(() => {
    if (highlightVersion === 0) return;
    const id = useChangeHighlightStore.getState().lastChangedId;
    const element = id ? shadowHostRef.current?.shadowRoot?.getElementById(id) : null;
    if (!id || !element) return;
    const pendingClear = highlightTimeouts.current.get(id);
    if (pendingClear !== undefined) {
      // Already flashing: force a reflow so re-setting the attribute
      // restarts the CSS animation instead of being a no-op mutation.
      window.clearTimeout(pendingClear);
      element.removeAttribute("data-changed");
      void element.offsetWidth;
    }
    element.setAttribute("data-changed", "true");
    highlightTimeouts.current.set(
      id,
      window.setTimeout(() => {
        element.removeAttribute("data-changed");
        highlightTimeouts.current.delete(id);
      }, SECTION_CHANGE_HIGHLIGHT_MS),
    );
  }, [highlightVersion]);
  useEffect(() => {
    const timeouts = highlightTimeouts.current;
    return () => timeouts.forEach((timeout) => window.clearTimeout(timeout));
  }, []);

  const togglePreviewFullscreen = async () => {
    if (document.fullscreenElement === previewFullscreenRef.current) {
      await document.exitFullscreen();
      return;
    }
    await previewFullscreenRef.current?.requestFullscreen();
  };

  const selectFromPoint = useCallback((x: number, y: number) => {
    const root = shadowHostRef.current?.shadowRoot;
    const target = root?.elementFromPoint(x, y);
    const section = target?.closest(".pv-section") as HTMLElement | null;
    select(section?.id || null);
  }, [select]);

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (mode !== "select") return;
    const target = shadowHostRef.current?.shadowRoot?.elementFromPoint(event.clientX, event.clientY);
    // Text takes precedence over section selection: once a section is selected,
    // its visible copy behaves like a Notion block rather than a canvas target.
    if (target?.closest("[data-inline-editor='true']")) return;
    pointerStart.current = { x: event.clientX, y: event.clientY };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const handlePointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    if (mode !== "select" || !pointerStart.current) return;
    const start = pointerStart.current;
    pointerStart.current = null;
    const distance = Math.hypot(event.clientX - start.x, event.clientY - start.y);
    if (distance < 8) {
      selectFromPoint(event.clientX, event.clientY);
      return;
    }
    const root = shadowHostRef.current?.shadowRoot;
    const drag = { left: Math.min(start.x, event.clientX), top: Math.min(start.y, event.clientY), right: Math.max(start.x, event.clientX), bottom: Math.max(start.y, event.clientY) };
    const match = bestIntersectingSection(drag, sections, (section) => root?.getElementById(section.id)?.getBoundingClientRect());
    select(match?.id ?? null);
  };

  const updateSection = (sectionId: string, updater: (section: SectionNode) => SectionNode) => {
    updateSite(activeSession.id, (site) => ({
      ...site,
      pages: site.pages.map((page, pageIndex) => pageIndex === 0 ? { ...page, sections: page.sections.map((section) => section.id === sectionId ? updater(section) : section) } : page),
    }));
  };

  // Shared dot-path setter for both text and image content edits — `path`
  // can index into arrays ("items.0.image") as well as plain object keys.
  const setContentAtPath = (sectionId: string, path: string, value: unknown) => {
    const keys = path.split(".");
    updateSection(sectionId, (section) => {
      const content = structuredClone(section.content) as Record<string, unknown>;
      let cursor: Record<string, unknown> | unknown[] = content;
      keys.forEach((key, index) => {
        const isFinal = index === keys.length - 1;
        if (isFinal) {
          if (Array.isArray(cursor)) cursor[Number(key)] = value;
          else cursor[key] = value;
          return;
        }
        cursor = Array.isArray(cursor) ? cursor[Number(key)] as Record<string, unknown> : cursor[key] as Record<string, unknown>;
      });
      return { ...section, content: content as SectionNode["content"] };
    });
  };

  const updateSectionText = (sectionId: string, path: string, value: string) =>
    setContentAtPath(sectionId, path, value);

  const updateSectionImage = (sectionId: string, path: string, image: ContentImage | undefined) =>
    setContentAtPath(sectionId, path, image);

  return (
    <div ref={workspaceRef} className="relative flex min-h-0 min-w-0 flex-1 overflow-hidden">
      <RuntimeProvider>
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border/80 bg-background/80 px-3 py-2 backdrop-blur sm:px-4">
            {generationMode === "agentic" ? <div ref={setAgenticToolbarHost} className="flex min-w-0 flex-1 items-center justify-between gap-3" /> : <>
              <span className="min-w-0 truncate text-sm font-medium text-muted-foreground">{activeSession.title}</span>
              <div className="flex shrink-0 items-center gap-2">
                <PreviewModeControls
                mode={mode}
                onToggleMode={() => setMode(mode === "select" ? "off" : "select")}
                isFullscreen={isPreviewFullscreen}
                onToggleFullscreen={() => void togglePreviewFullscreen()}
                />
              </div>
            </>}
          </div>
          <div
            ref={previewFullscreenRef}
            className={cn("flex min-h-0 flex-1 flex-col", isPreviewFullscreen && "bg-background")}
          >
            {generationMode === "agentic" ? <AgenticPreview
              chatId={activeSession.apiChatId}
              artifact={activeSession.agentic}
              editing={mode === "select"}
              onArtifactChange={(artifact) => setAgenticArtifact(activeSession.id, artifact)}
              requestedVersion={requestedVersion}
              onViewedRevisionChange={(version) => navigate(sitePath(activeSession.id, version))}
              mode={mode}
              onToggleMode={() => setMode(mode === "select" ? "off" : "select")}
              isFullscreen={isPreviewFullscreen}
              onToggleFullscreen={() => void togglePreviewFullscreen()}
              toolbarHost={agenticToolbarHost}
            /> : <div
              ref={previewRef}
              className={cn("relative min-h-0 flex-1 overflow-auto bg-background", mode === "select" && "cursor-crosshair")}
              onPointerDown={handlePointerDown}
              onPointerUp={handlePointerUp}
              onScroll={refreshSelectedRect}
            >
              <SiteRenderer
                site={activeSession.site}
                hostRef={shadowHostRef}
                editingSectionId={mode === "select" ? selectedSectionId : null}
                onTextChange={updateSectionText}
              />
              {mode === "select" && selectedSection && selectedRect && (
                <SectionEditorOverlay
                  section={selectedSection}
                  rect={selectedRect}
                  onThemeChange={(patch) => updateSection(selectedSection.id, (section) => ({ ...section, theme: { ...section.theme, ...patch } }))}
                  onContentPathChange={(path, value) => updateSectionText(selectedSection.id, path, value)}
                  onImageChange={(path, image) => updateSectionImage(selectedSection.id, path, image)}
                  onAskAssistant={requestAssistantEdit}
                />
              )}
            </div>}
          </div>
        </div>
        <FloatingPanel boundsRef={workspaceRef} onNewChat={() => navigate(sitePath(createSession()))}><Thread /></FloatingPanel>
      </RuntimeProvider>
    </div>
  );
}
