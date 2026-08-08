import { isPreviewRuntimeEvent, type PreviewRuntimeEvent } from "@fe-site-builder/schema";

export type RuntimeOptions = { pageId: string; parentOrigin: string; theme?: Record<string, string>; pages?: Array<{ id: string; path: string }> };

/** Installs the sole allowed executable behavior in agent-authored previews. */
export function installPreviewRuntime(options: RuntimeOptions): () => void {
  const selection = new Set<string>();
  const post = (event: PreviewRuntimeEvent) => window.parent.postMessage(event, options.parentOrigin);
  const closestBuilderNode = (target: EventTarget | null): HTMLElement | null =>
    target instanceof Element ? target.closest<HTMLElement>("[data-builder-id]") : null;
  for (const [token, value] of Object.entries(options.theme ?? {})) {
    if (/^--[A-Za-z0-9-_]+$/.test(token)) document.documentElement.style.setProperty(token, value);
  }
  document.documentElement.dataset.sitebuilderRuntime = "ready";
  const selectionStyle = document.createElement("style");
  selectionStyle.dataset.sitebuilderRuntime = "selection";
  selectionStyle.textContent = "[data-builder-id][data-sitebuilder-selected]{outline:2px solid #2563eb!important;outline-offset:3px;box-shadow:0 0 0 4px rgb(37 99 235 / .14)!important}[data-builder-id][data-sitebuilder-drop-target]{outline:2px dashed #16a34a!important;outline-offset:3px}";
  document.head.append(selectionStyle);
  const syncSelection = () => {
    document.querySelectorAll<HTMLElement>("[data-builder-id]").forEach((node) => {
      if (selection.has(node.dataset.builderId ?? "")) node.dataset.sitebuilderSelected = "true";
      else delete node.dataset.sitebuilderSelected;
    });
  };
  const syncDraggables = () => document.querySelectorAll<HTMLElement>("[data-builder-id]").forEach((node) => { node.draggable = !node.isContentEditable; });
  const textElement = (node: HTMLElement) => /^(a|button|h[1-6]|label|li|p|span)$/i.test(node.tagName);
  syncDraggables();
  post({ type: "sitebuilder:ready", pageId: options.pageId });

  const onClick = (event: MouseEvent) => {
    const node = closestBuilderNode(event.target);
    if (node) {
      event.preventDefault();
      const id = node.dataset.builderId!;
      if (event.shiftKey || event.metaKey || event.ctrlKey) {
        if (selection.has(id)) selection.delete(id);
        else selection.add(id);
      } else {
        selection.clear();
        selection.add(id);
      }
      syncSelection();
      post({ type: "sitebuilder:select", ids: [...selection] });
      return;
    }
    const navigation = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-sitebuilder-page]") : null;
    const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href]") : null;
    const destination = navigation?.dataset.sitebuilderPage
      ?? (link ? options.pages?.find((page) => page.path === new URL(link.href, location.href).pathname)?.id : undefined);
    if (destination) {
      event.preventDefault();
      post({ type: "sitebuilder:navigate", pageId: destination });
      return;
    }
    const form = event.target instanceof Element ? event.target.closest<HTMLFormElement>("form[data-sitebuilder-form]") : null;
    if (form) {
      event.preventDefault();
      const values: Record<string, string> = {};
      new FormData(form).forEach((value, key) => { values[key] = typeof value === "string" ? value : value.name; });
      post({ type: "sitebuilder:form-submit", formId: form.dataset.sitebuilderForm || form.id || "form", values });
    }
  };
  const onDoubleClick = (event: MouseEvent) => {
    const node = closestBuilderNode(event.target);
    if (!node || !textElement(node)) return;
    event.preventDefault();
    const original = node.innerHTML;
    node.dataset.sitebuilderOriginalHtml = original;
    node.contentEditable = "true";
    node.draggable = false;
    node.focus();
    const commit = () => {
      node.removeEventListener("blur", commit);
      node.contentEditable = "false";
      syncDraggables();
      const html = node.innerHTML;
      delete node.dataset.sitebuilderOriginalHtml;
      if (html !== original) post({ type: "sitebuilder:edit-html", id: node.dataset.builderId!, html, scrollY: window.scrollY });
    };
    node.addEventListener("blur", commit, { once: true });
  };
  const onDragStart = (event: DragEvent) => {
    const node = closestBuilderNode(event.target);
    if (!node || node.isContentEditable) return;
    const id = node.dataset.builderId!;
    if (!selection.has(id)) { selection.clear(); selection.add(id); syncSelection(); post({ type: "sitebuilder:select", ids: [...selection] }); }
    event.dataTransfer?.setData("text/plain", id);
    if (event.dataTransfer) event.dataTransfer.effectAllowed = "move";
  };
  const clearDropTarget = () => document.querySelectorAll<HTMLElement>("[data-sitebuilder-drop-target]").forEach((node) => delete node.dataset.sitebuilderDropTarget);
  const onDragOver = (event: DragEvent) => {
    const target = closestBuilderNode(event.target);
    if (!target || selection.has(target.dataset.builderId!)) return;
    event.preventDefault();
    clearDropTarget();
    target.dataset.sitebuilderDropTarget = "true";
    if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
  };
  const onDrop = (event: DragEvent) => {
    const target = closestBuilderNode(event.target);
    clearDropTarget();
    if (!target || selection.has(target.dataset.builderId!)) return;
    event.preventDefault();
    const rect = target.getBoundingClientRect();
    const position = event.clientY < rect.top + rect.height / 2 ? "before" : "after";
    post({ type: "sitebuilder:move", ids: [...selection], targetId: target.dataset.builderId!, position, scrollY: window.scrollY });
  };
  const onScroll = () => post({ type: "sitebuilder:scroll", y: window.scrollY });
  const clearSelection = () => { selection.clear(); syncSelection(); post({ type: "sitebuilder:select", ids: [] }); };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Escape") {
      const active = document.activeElement as HTMLElement | null;
      if (active?.isContentEditable) {
        active.innerHTML = active.dataset.sitebuilderOriginalHtml ?? active.innerHTML;
        active.blur();
      }
      clearSelection();
      return;
    }
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "b" && (document.activeElement as HTMLElement | null)?.isContentEditable) {
      event.preventDefault();
      document.execCommand("bold");
    }
  };
  const onMessage = (event: MessageEvent) => {
    const data = event.data as { type?: unknown; y?: unknown };
    if (event.source === window.parent && data?.type === "sitebuilder:restore-scroll" && typeof data.y === "number") window.scrollTo({ top: data.y });
    if (event.source === window.parent && data?.type === "sitebuilder:clear-selection") clearSelection();
  };
  document.addEventListener("click", onClick, true);
  document.addEventListener("dblclick", onDoubleClick, true);
  document.addEventListener("dragstart", onDragStart, true);
  document.addEventListener("dragover", onDragOver, true);
  document.addEventListener("drop", onDrop, true);
  document.addEventListener("dragend", clearDropTarget, true);
  window.addEventListener("scroll", onScroll, true);
  window.addEventListener("keydown", onKeyDown, true);
  window.addEventListener("message", onMessage);
  return () => {
    document.removeEventListener("click", onClick, true);
    document.removeEventListener("dblclick", onDoubleClick, true);
    document.removeEventListener("dragstart", onDragStart, true);
    document.removeEventListener("dragover", onDragOver, true);
    document.removeEventListener("drop", onDrop, true);
    document.removeEventListener("dragend", clearDropTarget, true);
    window.removeEventListener("scroll", onScroll, true);
    window.removeEventListener("keydown", onKeyDown, true);
    window.removeEventListener("message", onMessage);
    selectionStyle.remove();
  };
}

/** Parent-side guard: do not accept messages from another iframe or origin. */
export function acceptPreviewMessage(event: MessageEvent, frame: HTMLIFrameElement, expectedOrigin: string): PreviewRuntimeEvent | undefined {
  if (event.origin !== expectedOrigin || event.source !== frame.contentWindow || !isPreviewRuntimeEvent(event.data)) return undefined;
  return event.data;
}

/** Serialized into the isolated document by the API; no generated script runs. */
export function previewRuntimeSource(options: RuntimeOptions): string {
  const encoded = JSON.stringify(options).replace(/</g, "\\u003c");
  // `installPreviewRuntime` deliberately closes over nothing, so its emitted
  // function body is the single executable payload injected into a preview.
  return `(${installPreviewRuntime.toString()})(${encoded});`;
}
