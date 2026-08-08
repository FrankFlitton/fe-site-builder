import { Maximize2, MessageCircle, Minimize2, Plus, X } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode, type RefObject } from "react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

type Size = { width: number };
type Position = { left: number };

const COMPACT: Size = { width: 380 };
const EXPANDED: Size = { width: 520 };
const MIN: Size = { width: 320 };
const EDGE = 20;

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), Math.max(min, max));
}

function useDesktop() {
  const [desktop, setDesktop] = useState(() => typeof window.matchMedia !== "function" || window.matchMedia("(min-width: 768px)").matches);
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const query = window.matchMedia("(min-width: 768px)");
    const update = () => setDesktop(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return desktop;
}

export function FloatingPanel({ boundsRef, children, onNewChat }: { boundsRef: RefObject<HTMLElement | null>; children: ReactNode; onNewChat?: () => void }) {
  const isDesktop = useDesktop();
  const [minimized, setMinimized] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [size, setSize] = useState<Size>(COMPACT);
  const [position, setPosition] = useState<Position>();
  const panelRef = useRef<HTMLElement>(null);
  const launcherRef = useRef<HTMLButtonElement>(null);
  const dragRef = useRef<{ x: number; left: number } | undefined>(undefined);
  const resizeRef = useRef<{ x: number; width: number } | undefined>(undefined);

  const bounds = () => boundsRef.current?.getBoundingClientRect();
  const limitPosition = (next: Position, nextSize = size) => {
    const rect = bounds();
    if (!rect) return next;
    return {
      left: clamp(next.left, EDGE, Math.max(EDGE, rect.width - nextSize.width - EDGE)),
    };
  };
  const updateInitialPosition = () => {
    const rect = bounds();
    if (!rect) return;
    setPosition((current) => current ? limitPosition(current) : limitPosition({ left: EDGE }));
  };

  useLayoutEffect(() => {
    updateInitialPosition();
    const element = boundsRef.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(updateInitialPosition);
    observer.observe(element);
    return () => observer.disconnect();
  // Position is intentionally updated by ResizeObserver rather than by every render.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [boundsRef.current]);

  useEffect(() => {
    if (!isDesktop) return;
    setPosition((current) => current && limitPosition(current));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isDesktop, size]);

  useEffect(() => {
    if (minimized) launcherRef.current?.focus();
  }, [minimized]);

  // AgenticPreview dispatches this only after Ask AI has collected a valid
  // selected-element reference. Open the dock before Composer receives that
  // reference so its existing focus handoff lands in a visible assistant.
  useEffect(() => {
    const openForEditorReference = () => {
      setMinimized(false);
      requestAnimationFrame(() => panelRef.current?.focus());
    };
    document.addEventListener("sitebuilder:agentic-reference", openForEditorReference);
    return () => document.removeEventListener("sitebuilder:agentic-reference", openForEditorReference);
  }, []);

  const toggleMinimized = () => {
    setMinimized((current) => !current);
    if (minimized) requestAnimationFrame(() => panelRef.current?.focus());
  };
  const toggleExpanded = () => {
    const nextExpanded = !expanded;
    const nextSize = nextExpanded ? EXPANDED : COMPACT;
    setExpanded(nextExpanded);
    setSize(nextSize);
    setPosition((current) => current && limitPosition(current, nextSize));
  };
  const startDrag = (event: PointerEvent<HTMLDivElement>) => {
    // Header controls must never be captured as a drag. Pointer capture moves
    // the subsequent pointer-up/click target to the header in some browsers,
    // which otherwise makes the close/expand controls appear unresponsive.
    if (!isDesktop || event.button !== 0 || !position || (event.target as HTMLElement).closest("[data-floating-panel-control]")) return;
    dragRef.current = { x: event.clientX, left: position.left };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const drag = (event: PointerEvent<HTMLDivElement>) => {
    const start = dragRef.current;
    if (!start) return;
    setPosition(limitPosition({ left: start.left + event.clientX - start.x }));
  };
  const stopDrag = () => { dragRef.current = undefined; };
  const startResize = (event: PointerEvent<HTMLDivElement>) => {
    if (!isDesktop) return;
    resizeRef.current = { x: event.clientX, width: size.width };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const resize = (event: PointerEvent<HTMLDivElement>) => {
    const start = resizeRef.current;
    const rect = bounds();
    if (!start || !rect) return;
    const next = { width: clamp(start.width + event.clientX - start.x, MIN.width, Math.min(680, rect.width - (position?.left ?? EDGE) - EDGE)) };
    setExpanded(false);
    setSize(next);
  };
  const resizeWithKeyboard = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (!isDesktop) return;
    const delta = event.shiftKey ? 32 : 16;
    const changes: Record<string, number> = {
      ArrowRight: size.width + delta,
      ArrowLeft: size.width - delta,
    };
    const width = changes[event.key];
    if (width === undefined) return;
    event.preventDefault();
    const rect = bounds();
    if (!rect) return;
    setSize({ width: clamp(width, MIN.width, Math.min(680, rect.width - (position?.left ?? EDGE) - EDGE)) });
    setExpanded(false);
  };

  return (
    <>
      <button ref={launcherRef} type="button" aria-label="Open chat" onClick={toggleMinimized} className={cn("absolute bottom-5 left-5 z-30 flex size-12 items-center justify-center rounded-2xl bg-foreground text-background shadow-lg transition hover:scale-[1.03] focus-visible:outline-2 focus-visible:outline-offset-2", !minimized && "pointer-events-none scale-90 opacity-0")}><MessageCircle className="size-5" /></button>
      <section
        ref={panelRef}
        tabIndex={-1}
        data-testid="floating-chat-dock"
        data-mobile-sheet={!isDesktop || undefined}
        data-minimized={minimized || undefined}
        className={cn("absolute z-30 flex overflow-hidden border border-border/80 bg-background/88 shadow-[0_22px_65px_-28px_rgba(0,0,0,0.38)] backdrop-blur-xl transition-[opacity,transform,width,height] duration-200 motion-reduce:transition-none", isDesktop ? "rounded-3xl" : "inset-x-0 bottom-0 rounded-t-3xl border-x-0 border-b-0", minimized && "pointer-events-none translate-y-3 opacity-0")}
        style={isDesktop ? { width: size.width, height: "min(78%, 680px)", left: position?.left ?? EDGE, bottom: EDGE } : { height: "min(68dvh, 560px)" }}
        aria-label="Chat workspace"
        onKeyDown={(event) => { if (event.key === "Escape") { event.preventDefault(); setMinimized(true); } }}
      >
        <div className="flex min-h-0 flex-1 flex-col">
          <div onPointerDown={startDrag} onPointerMove={drag} onPointerUp={stopDrag} className={cn("flex shrink-0 touch-none items-center justify-between border-b border-border/70 px-3 py-2", isDesktop && "cursor-grab active:cursor-grabbing")}>
            <span className="flex items-center gap-2 text-sm font-medium"><span className="size-2 rounded-full bg-emerald-500" /> Assistant</span>
            <div className="flex items-center gap-0.5">
              {onNewChat && <Button data-floating-panel-control type="button" variant="ghost" size="sm" className="h-7 gap-1 px-2 text-xs" onPointerDown={(event) => event.stopPropagation()} onClick={onNewChat} aria-label="New chat"><Plus className="size-3.5" /> <span className="hidden lg:inline">New chat</span></Button>}
              {isDesktop && <Button data-floating-panel-control type="button" variant="ghost" size="icon" className="size-7" onPointerDown={(event) => event.stopPropagation()} onClick={toggleExpanded} aria-label={expanded ? "Collapse chat" : "Expand chat"}>{expanded ? <Minimize2 className="size-3.5" /> : <Maximize2 className="size-3.5" />}</Button>}
              <Button data-floating-panel-control type="button" variant="ghost" size="icon" className="size-7" onPointerDown={(event) => event.stopPropagation()} onClick={() => setMinimized(true)} aria-label="Minimize chat"><X className="size-3.5" /></Button>
            </div>
          </div>
          <div className="min-h-0 flex-1">{children}</div>
          {isDesktop && <div role="separator" tabIndex={0} aria-label="Resize chat width" aria-orientation="vertical" onPointerDown={startResize} onPointerMove={resize} onPointerUp={() => { resizeRef.current = undefined; }} onKeyDown={resizeWithKeyboard} className="absolute bottom-1 right-1 size-5 cursor-ew-resize rounded-br-2xl after:absolute after:bottom-1 after:right-1 after:h-2 after:w-2 after:border-b after:border-r after:border-muted-foreground/70 focus-visible:outline-2 focus-visible:outline-ring" />}
        </div>
      </section>
    </>
  );
}
