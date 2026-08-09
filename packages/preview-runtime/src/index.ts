import { isPreviewRuntimeEvent, type PreviewRuntimeEvent } from "@fe-site-builder/schema";

export type RuntimeOptions = { pageId: string; parentOrigin: string; theme?: Record<string, string>; pages?: Array<{ id: string; path: string }> };

/**
 * Installs the sole allowed executable behavior in agent-authored previews.
 *
 * Must close over nothing outside its own body — see `previewRuntimeSource`
 * below, which serializes this function via `.toString()`. That means the
 * builder-ID constants/hash inlined just below duplicate
 * `packages/schema/src/builderIds.ts` (used directly by `packages/agentic-engine`,
 * which has no such constraint) rather than importing it. See
 * `builderIdHashForParityTesting` at the bottom of this file for the test
 * that keeps the two copies from silently drifting.
 */
export function installPreviewRuntime(options: RuntimeOptions): () => void {
  const selection = new Set<string>();
  const editableElementSelector = "main,section,article,aside,header,footer,nav,div,figure,form,ul,ol,li,h1,h2,h3,h4,h5,h6,p,blockquote,pre,button,a,label,input,textarea,select,img,picture,video,audio";
  const builderIdPattern = /^[A-Za-z0-9_-]+$/;
  const builderIdHash = (value: string) => {
    let hash = 2_166_136_261;
    for (let index = 0; index < value.length; index++) {
      hash ^= value.charCodeAt(index);
      hash = Math.imul(hash, 16_777_619);
    }
    return (hash >>> 0).toString(36);
  };
  const builderElementPath = (element: Element) => {
    const segments: string[] = [];
    let node: Element | null = element;
    while (node) {
      const tagName = node.tagName.toLowerCase();
      const siblings = [...node.parentElement?.children ?? []].filter((sibling) => sibling.tagName.toLowerCase() === tagName);
      segments.unshift(`${tagName}:${siblings.indexOf(node)}`);
      node = node.parentElement;
    }
    return segments.join("/");
  };
  // Backfill legacy promoted pages that predate builder-owned IDs. The engine
  // runs this same deterministic derivation before applying the first editor
  // command, then promotion writes the IDs into the new revision for good.
  const ensureBuilderIds = () => {
    const used = new Set<string>();
    document.querySelectorAll<HTMLElement>("[data-builder-id]").forEach((node) => {
      const id = node.dataset.builderId;
      if (!id || !builderIdPattern.test(id) || used.has(id)) delete node.dataset.builderId;
      else used.add(id);
    });
    document.querySelectorAll<HTMLElement>(editableElementSelector).forEach((node) => {
      if (node.dataset.builderId) return;
      const baseId = `builder-${builderIdHash(`${options.pageId}:${builderElementPath(node)}`)}`;
      let id = baseId;
      let collision = 1;
      while (used.has(id)) id = `${baseId}-${collision++}`;
      used.add(id);
      node.dataset.builderId = id;
    });
  };
  const post = (event: PreviewRuntimeEvent) => window.parent.postMessage(event, options.parentOrigin);
  const closestBuilderNode = (target: EventTarget | null): HTMLElement | null =>
    target instanceof Element ? target.closest<HTMLElement>("[data-builder-id]") : null;
  const builderNodeById = (id: string) => [...document.querySelectorAll<HTMLElement>("[data-builder-id]")]
    .find((node) => node.dataset.builderId === id);
  // Older generated pages sometimes omitted data-builder-dropzone from an
  // otherwise obvious content column. Direct builder-id children are the
  // same structural signal, so accept those containers as flow targets too.
  const acceptsFlowChildren = (node: HTMLElement) => node.dataset.builderDropzone !== undefined
    || [...node.children].some((child) => child instanceof HTMLElement && child.dataset.builderId !== undefined);
  const textElement = (node: HTMLElement) => /^(a|button|h[1-6]|label|li|p|span)$/i.test(node.tagName);
  // Blocks remain structural units. A generated author may explicitly opt a
  // leaf in with data-builder-editable; otherwise editing a container could
  // silently remove its nested, separately-addressable builder nodes.
  const isTextEditable = (node: HTMLElement) => textElement(node)
    || (node.childElementCount === 0
      && !node.matches("img, picture, source, svg, video, audio, input, textarea, select, option")
      && !!node.textContent?.trim());
  type DragState = {
    ids: string[];
    nodes: HTMLElement[];
    originals: Array<{ node: HTMLElement; parent: Node; next: Node | null }>;
    targetId?: string;
    position?: "before" | "after" | "inside";
    committed?: boolean;
  };
  let dragState: DragState | undefined;
  let editing: { node: HTMLElement; original: string } | undefined;
  type MarqueeState = { startX: number; startY: number; baseline: string[]; moved: boolean };
  let marquee: MarqueeState | undefined;
  // Set once an actual (moved) marquee drag completes, and consumed by the
  // very next click — otherwise the native click that follows a mouseup
  // would re-run onClick's own select/toggle logic against whatever ended up
  // under the pointer, undoing part of what the marquee just selected.
  let marqueeJustFinished = false;
  const changeTimeouts = new Map<string, ReturnType<typeof setTimeout>>();
  // Off until the parent frame explicitly turns it on (see "sitebuilder:set-edit-mode").
  // A preview opened standalone — not embedded in the builder — has no
  // parent to ever send that message, so it must default to a plain,
  // click-through page rather than getting stuck in edit mode forever.
  let editMode = false;
  // Real DOM framing state, not a message handshake — true exactly when
  // this script is running inside the builder's sandboxed <iframe>.
  const embedded = window.parent !== window;
  for (const [token, value] of Object.entries(options.theme ?? {})) {
    if (/^--[A-Za-z0-9-_]+$/.test(token)) document.documentElement.style.setProperty(token, value);
  }
  document.documentElement.dataset.sitebuilderRuntime = "ready";
  ensureBuilderIds();
  const selectionStyle = document.createElement("style");
  selectionStyle.dataset.sitebuilderRuntime = "selection";
  selectionStyle.textContent = `
    [data-builder-id]{transition:outline-color .12s ease,box-shadow .12s ease}
    [data-builder-id][data-sitebuilder-selected]{outline:2px solid #2563eb!important;outline-offset:3px;box-shadow:0 0 0 4px rgb(37 99 235 / .14)!important}
    [data-builder-id][data-sitebuilder-drop-target]{position:relative;outline:2px solid #16a34a!important;outline-offset:3px}
    [data-builder-id][data-sitebuilder-drop-position=before]::before,[data-builder-id][data-sitebuilder-drop-position=after]::after{content:"";position:absolute;z-index:2147483647;left:-5px;right:-5px;height:3px;border-radius:999px;background:#16a34a;box-shadow:0 0 0 2px rgb(255 255 255 / .9)}
    [data-builder-id][data-sitebuilder-drop-position=before]::before{top:-6px}
    [data-builder-id][data-sitebuilder-drop-position=after]::after{bottom:-6px}
    [data-builder-id][data-sitebuilder-changed]{outline:2px solid #f59e0b!important;outline-offset:3px;animation:sitebuilder-changed-flash 1400ms ease-out}
    @keyframes sitebuilder-changed-flash{0%{box-shadow:0 0 0 6px rgb(245 158 11 / .22)}100%{box-shadow:0 0 0 0 transparent}}
    [data-sitebuilder-runtime=marquee]{position:fixed;z-index:2147483647;display:none;border:1px solid #2563eb;background:rgb(37 99 235 / .12);pointer-events:none}
  `;
  document.head.append(selectionStyle);
  const marqueeBox = document.createElement("div");
  marqueeBox.dataset.sitebuilderRuntime = "marquee";
  document.body.append(marqueeBox);
  const syncSelection = () => {
    document.querySelectorAll<HTMLElement>("[data-builder-id]").forEach((node) => {
      if (selection.has(node.dataset.builderId ?? "")) node.dataset.sitebuilderSelected = "true";
      else delete node.dataset.sitebuilderSelected;
    });
  };
  const syncDraggables = () => document.querySelectorAll<HTMLElement>("[data-builder-id]").forEach((node) => { node.draggable = editMode && !node.isContentEditable; });
  const selectionItems = () => [...selection].flatMap((id) => {
    const node = builderNodeById(id);
    if (!node) return [];
    const rect = node.getBoundingClientRect();
    const style = getComputedStyle(node);
    const label = node.dataset.builderLabel
      || node.getAttribute("aria-label")
      || node.textContent?.replace(/\s+/g, " ").trim().slice(0, 56)
      || node.tagName.toLowerCase();
    return [{ id, label, tagName: node.tagName.toLowerCase(), textEditable: isTextEditable(node), color: style.color, backgroundColor: style.backgroundColor, rect: { left: rect.left, top: rect.top, width: rect.width, height: rect.height } }];
  });
  const postSelection = () => post({ type: "sitebuilder:select", ids: [...selection], items: selectionItems() });
  const setSelection = (ids: Iterable<string>) => {
    selection.clear();
    for (const id of ids) selection.add(id);
    syncSelection();
    postSelection();
  };
  const setEditMode = (active: boolean) => {
    editMode = active;
    if (!active) {
      if (editing) commitEditing();
      selection.clear();
      syncSelection();
      postSelection();
      marquee = undefined;
      marqueeBox.style.display = "none";
    }
    syncDraggables();
  };
  syncDraggables();
  post({ type: "sitebuilder:ready", pageId: options.pageId });

  const onClick = (event: MouseEvent) => {
    if (marqueeJustFinished) {
      marqueeJustFinished = false;
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    const navigation = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-sitebuilder-page]") : null;
    const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href]") : null;
    const destination = navigation?.dataset.sitebuilderPage
      ?? (link ? options.pages?.find((page) => page.path === new URL(link.href, location.href).pathname)?.id : undefined);
    // A page link is an interaction, not an edit target. Holding a modifier
    // preserves access to link selection when its visual styling is what the
    // user wants to edit. Only hijack the click when a parent frame is
    // actually there to receive the navigate message and swap the page —
    // a preview opened standalone has nobody to hand off to, so it must
    // fall through to the link's own href instead of silently going dead.
    if (destination && embedded && !event.shiftKey && !event.metaKey && !event.ctrlKey) {
      event.preventDefault();
      post({ type: "sitebuilder:navigate", pageId: destination });
      return;
    }
    const form = event.target instanceof Element ? event.target.closest<HTMLFormElement>("form[data-sitebuilder-form]") : null;
    if (!editMode) {
      if (form) {
        event.preventDefault();
        const values: Record<string, string> = {};
        new FormData(form).forEach((value, key) => { values[key] = typeof value === "string" ? value : value.name; });
        post({ type: "sitebuilder:form-submit", formId: form.dataset.sitebuilderForm || form.id || "form", values });
      }
      return;
    }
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
      postSelection();
      return;
    }
    if (destination && embedded) {
      event.preventDefault();
      post({ type: "sitebuilder:navigate", pageId: destination });
      return;
    }
    if (form) {
      event.preventDefault();
      const values: Record<string, string> = {};
      new FormData(form).forEach((value, key) => { values[key] = typeof value === "string" ? value : value.name; });
      post({ type: "sitebuilder:form-submit", formId: form.dataset.sitebuilderForm || form.id || "form", values });
    }
  };
  const onDoubleClick = (event: MouseEvent) => {
    if (!editMode) return;
    const node = closestBuilderNode(event.target);
    if (!node || !isTextEditable(node)) return;
    event.preventDefault();
    beginEditing(node);
  };
  const beginEditing = (node: HTMLElement) => {
    if (!isTextEditable(node)) return;
    if (editing?.node === node) return;
    commitEditing();
    const original = node.innerHTML;
    editing = { node, original };
    node.dataset.sitebuilderOriginalHtml = original;
    node.contentEditable = "true";
    node.draggable = false;
    node.focus();
    const range = document.createRange();
    range.selectNodeContents(node);
    range.collapse(false);
    const browserSelection = window.getSelection();
    browserSelection?.removeAllRanges();
    browserSelection?.addRange(range);
    node.addEventListener("blur", commitEditing, { once: true });
  };
  const commitEditing = () => {
    if (!editing) return;
    const { node, original } = editing;
    editing = undefined;
    node.contentEditable = "false";
    syncDraggables();
    const html = node.innerHTML;
    delete node.dataset.sitebuilderOriginalHtml;
    if (html !== original) post({ type: "sitebuilder:edit-html", id: node.dataset.builderId!, html, scrollY: window.scrollY });
  };
  const formatEditing = (command: "bold" | "italic") => {
    if (!editing) return;
    document.execCommand(command);
    commitEditing();
  };
  const selectedTopLevelNodes = () => [...selection]
    .map((id) => builderNodeById(id))
    .filter((node): node is HTMLElement => !!node)
    .filter((node, _index, nodes) => !nodes.some((other) => other !== node && other.contains(node)));
  const rectsIntersect = (a: DOMRect, b: { left: number; top: number; right: number; bottom: number }) =>
    a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
  // A container's box always overlaps the marquee whenever any descendant's
  // does, so a naive "every touched node" pass always includes every ancestor
  // up to <body> — dropping straight to selectedTopLevelNodes's "contained by
  // another hit" filter collapses that to one giant shared ancestor (e.g. the
  // whole <header>) instead of the individual nav items or cards the user
  // actually dragged over. Two passes fix it: first reduce to the touched
  // *leaves* (nodes that don't themselves contain another hit — dropping the
  // incidental ancestors), then re-group those leaves by their shared direct
  // child of the leaves' nearest common ancestor, so a drag spanning several
  // of a card's children still resolves to one hit — the card.
  const marqueeTopLevelHits = (rect: { left: number; top: number; right: number; bottom: number }) => {
    const hits = [...document.querySelectorAll<HTMLElement>("[data-builder-id]")].filter((node) => rectsIntersect(node.getBoundingClientRect(), rect));
    const leaves = hits.filter((node) => !hits.some((other) => other !== node && node.contains(other)));
    if (!leaves.length) return [];
    let ancestor: HTMLElement = leaves[0];
    for (const leaf of leaves) while (!ancestor.contains(leaf)) ancestor = ancestor.parentElement ?? document.documentElement;
    const representatives = new Set<HTMLElement>();
    for (const leaf of leaves) {
      let node = leaf;
      while (node !== ancestor && node.parentElement && node.parentElement !== ancestor) node = node.parentElement;
      representatives.add(node);
    }
    return [...representatives];
  };
  // Every builder node is draggable=true (for block reordering), and native
  // HTML5 drag always wins a plain drag gesture started on one — so marquee
  // selection only starts from empty space, or with a modifier held (which
  // also preventDefaults the mousedown to keep the browser from hijacking
  // the gesture into a native drag instead).
  const onMouseDown = (event: MouseEvent) => {
    if (!editMode || event.button !== 0 || editing) return;
    if (event.target instanceof HTMLElement && (event.target.isContentEditable || /^(input|textarea|select)$/i.test(event.target.tagName))) return;
    const node = closestBuilderNode(event.target);
    const additive = event.shiftKey || event.metaKey || event.ctrlKey;
    if (node && !additive) return;
    event.preventDefault();
    marquee = { startX: event.clientX, startY: event.clientY, baseline: additive ? [...selection] : [], moved: false };
  };
  const onMouseMove = (event: MouseEvent) => {
    if (!marquee) return;
    if (!marquee.moved && Math.hypot(event.clientX - marquee.startX, event.clientY - marquee.startY) < 4) return;
    marquee.moved = true;
    const rect = {
      left: Math.min(marquee.startX, event.clientX),
      top: Math.min(marquee.startY, event.clientY),
      right: Math.max(marquee.startX, event.clientX),
      bottom: Math.max(marquee.startY, event.clientY),
    };
    marqueeBox.style.display = "block";
    marqueeBox.style.left = `${rect.left}px`;
    marqueeBox.style.top = `${rect.top}px`;
    marqueeBox.style.width = `${rect.right - rect.left}px`;
    marqueeBox.style.height = `${rect.bottom - rect.top}px`;
    setSelection(new Set([...marquee.baseline, ...marqueeTopLevelHits(rect).map((hit) => hit.dataset.builderId!)]));
  };
  const onMouseUp = () => {
    if (!marquee) return;
    if (marquee.moved) marqueeJustFinished = true;
    marquee = undefined;
    marqueeBox.style.display = "none";
  };
  const onDragStart = (event: DragEvent) => {
    if (!editMode) return;
    const node = closestBuilderNode(event.target);
    if (!node || node.isContentEditable) return;
    const id = node.dataset.builderId!;
    if (!selection.has(id)) setSelection([id]);
    const nodes = selectedTopLevelNodes();
    dragState = {
      ids: nodes.map((item) => item.dataset.builderId!),
      nodes,
      originals: nodes.map((item) => ({ node: item, parent: item.parentNode!, next: item.nextSibling })),
    };
    event.dataTransfer?.setData("text/plain", id);
    if (event.dataTransfer) event.dataTransfer.effectAllowed = "move";
  };
  const clearDropTarget = () => document.querySelectorAll<HTMLElement>("[data-sitebuilder-drop-target]").forEach((node) => {
    delete node.dataset.sitebuilderDropTarget;
    delete node.dataset.sitebuilderDropPosition;
  });
  // Deliberately does not touch the DOM: reparenting the actual dragged
  // node(s) here (as an earlier version did, to preview the reflow live)
  // moves them to sit right under the pointer, so the next dragover tick
  // hit-tests onto the dragged node itself, trips the self-drag guard below,
  // and skips preventDefault — which tells the browser to reject the drop.
  // `drop` never fires, only `dragend` does, silently reverting the move.
  // The outline + before/after line (see selectionStyle above) give enough
  // visual feedback without moving real content until a `drop` commits it.
  const applyMove = (target: HTMLElement, position: "before" | "after" | "inside", nodes: HTMLElement[]) => {
    if (position === "inside") target.append(...nodes);
    else if (position === "before") target.before(...nodes);
    else {
      let anchor: HTMLElement = target;
      for (const node of nodes) { anchor.after(node); anchor = node; }
    }
  };
  const onDragOver = (event: DragEvent) => {
    if (!editMode) return;
    const target = closestBuilderNode(event.target);
    if (!target || !dragState || dragState.ids.includes(target.dataset.builderId!) || dragState.nodes.some((node) => node.contains(target))) return;
    event.preventDefault();
    clearDropTarget();
    target.dataset.sitebuilderDropTarget = "true";
    const rect = target.getBoundingClientRect();
    const position = acceptsFlowChildren(target) && event.clientY > rect.top + rect.height * .28 && event.clientY < rect.bottom - rect.height * .28
      ? "inside"
      : event.clientY < rect.top + rect.height / 2 ? "before" : "after";
    target.dataset.sitebuilderDropPosition = position;
    dragState.targetId = target.dataset.builderId;
    dragState.position = position;
    if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
  };
  const onDrop = (event: DragEvent) => {
    const plannedTarget = dragState?.targetId;
    const plannedPosition = dragState?.position;
    clearDropTarget();
    if (!dragState || !plannedTarget || !plannedPosition) return;
    const target = builderNodeById(plannedTarget);
    if (!target) return;
    event.preventDefault();
    applyMove(target, plannedPosition, dragState.nodes);
    dragState.committed = true;
    post({ type: "sitebuilder:move", ids: dragState.ids, targetId: plannedTarget, position: plannedPosition, scrollY: window.scrollY });
  };
  const onDragEnd = () => {
    clearDropTarget();
    if (dragState && !dragState.committed) {
      for (const { node, parent, next } of [...dragState.originals].reverse()) parent.insertBefore(node, next);
    }
    dragState = undefined;
  };
  const onScroll = () => { post({ type: "sitebuilder:scroll", y: window.scrollY }); if (selection.size) postSelection(); };
  const clearSelection = () => setSelection([]);
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Escape") {
      const active = document.activeElement as HTMLElement | null;
      // The iframe is a separate browsing context: once focus moves inside
      // it (e.g. clicking to select a node), Escape never reaches the
      // parent window's keydown listener at all. Handle it here only when
      // there's actually local state to dismiss; otherwise hand off to the
      // parent's overlay stack so it gets a turn instead of the keypress
      // silently vanishing into the iframe every time.
      const hadLocalState = selection.size > 0 || !!active?.isContentEditable;
      if (active?.isContentEditable) {
        active.innerHTML = active.dataset.sitebuilderOriginalHtml ?? active.innerHTML;
        active.blur();
      }
      clearSelection();
      if (!hadLocalState) post({ type: "sitebuilder:escape" });
      return;
    }
    if ((event.metaKey || event.ctrlKey) && ["b", "i"].includes(event.key.toLowerCase()) && (document.activeElement as HTMLElement | null)?.isContentEditable) {
      event.preventDefault();
      document.execCommand(event.key.toLowerCase() === "b" ? "bold" : "italic");
    }
  };
  const onMessage = (event: MessageEvent) => {
    const data = event.data as { type?: unknown; y?: unknown; id?: unknown; command?: unknown; active?: unknown; ids?: unknown; property?: unknown; value?: unknown; src?: unknown };
    if (event.source === window.parent && data?.type === "sitebuilder:restore-scroll" && typeof data.y === "number") window.scrollTo({ top: data.y });
    if (event.source === window.parent && data?.type === "sitebuilder:clear-selection") clearSelection();
    if (event.source === window.parent && data?.type === "sitebuilder:set-edit-mode" && typeof data.active === "boolean") setEditMode(data.active);
    if (event.source === window.parent && data?.type === "sitebuilder:begin-edit" && typeof data.id === "string") {
      const node = builderNodeById(data.id);
      if (node) beginEditing(node);
    }
    if (event.source === window.parent && data?.type === "sitebuilder:format-text" && (data.command === "bold" || data.command === "italic")) formatEditing(data.command);
    if (event.source === window.parent && data?.type === "sitebuilder:apply-style" && Array.isArray(data.ids)
      && data.ids.every((id) => typeof id === "string") && typeof data.property === "string" && typeof data.value === "string") {
      for (const id of data.ids) builderNodeById(id)?.style.setProperty(data.property, data.value);
      if (selection.size) postSelection();
    }
    if (event.source === window.parent && data?.type === "sitebuilder:set-image" && typeof data.id === "string" && typeof data.src === "string") {
      const image = builderNodeById(data.id);
      if (image?.matches("img")) image.setAttribute("src", data.src);
    }
    if (event.source === window.parent && data?.type === "sitebuilder:highlight-changed" && Array.isArray(data.ids)
      && data.ids.every((id) => typeof id === "string")) {
      for (const id of data.ids) {
        const node = builderNodeById(id);
        if (!node) continue;
        const pending = changeTimeouts.get(id);
        if (pending !== undefined) {
          // Already flashing: force a reflow so re-setting the attribute
          // restarts the animation instead of being a no-op mutation.
          clearTimeout(pending);
          delete node.dataset.sitebuilderChanged;
          void node.offsetWidth;
        }
        node.dataset.sitebuilderChanged = "true";
        changeTimeouts.set(id, setTimeout(() => {
          delete node.dataset.sitebuilderChanged;
          changeTimeouts.delete(id);
        }, 1_400));
      }
    }
  };
  document.addEventListener("click", onClick, true);
  document.addEventListener("dblclick", onDoubleClick, true);
  document.addEventListener("mousedown", onMouseDown, true);
  document.addEventListener("mousemove", onMouseMove, true);
  document.addEventListener("mouseup", onMouseUp, true);
  document.addEventListener("dragstart", onDragStart, true);
  document.addEventListener("dragover", onDragOver, true);
  document.addEventListener("drop", onDrop, true);
  document.addEventListener("dragend", onDragEnd, true);
  window.addEventListener("scroll", onScroll, true);
  window.addEventListener("keydown", onKeyDown, true);
  window.addEventListener("message", onMessage);
  return () => {
    document.removeEventListener("click", onClick, true);
    document.removeEventListener("dblclick", onDoubleClick, true);
    document.removeEventListener("mousedown", onMouseDown, true);
    document.removeEventListener("mousemove", onMouseMove, true);
    document.removeEventListener("mouseup", onMouseUp, true);
    document.removeEventListener("dragstart", onDragStart, true);
    document.removeEventListener("dragover", onDragOver, true);
    document.removeEventListener("drop", onDrop, true);
    document.removeEventListener("dragend", onDragEnd, true);
    window.removeEventListener("scroll", onScroll, true);
    window.removeEventListener("keydown", onKeyDown, true);
    window.removeEventListener("message", onMessage);
    for (const timeout of changeTimeouts.values()) clearTimeout(timeout);
    selectionStyle.remove();
    marqueeBox.remove();
  };
}

/** Parent-side guard: do not accept messages from another iframe or origin. */
export function acceptPreviewMessage(event: MessageEvent, frame: HTMLIFrameElement, expectedOrigin: string): PreviewRuntimeEvent | undefined {
  if (event.origin !== expectedOrigin || event.source !== frame.contentWindow || !isPreviewRuntimeEvent(event.data)) return undefined;
  return event.data;
}

/**
 * Byte-identical copy of the hash inlined in `installPreviewRuntime` above,
 * exported only so a test can assert it matches
 * `packages/schema/src/builderIds.ts`'s `builderIdHash` — never call this
 * from application code, and never let it drift from the inline copy.
 */
export function builderIdHashForParityTesting(value: string): string {
  let hash = 2_166_136_261;
  for (let index = 0; index < value.length; index++) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16_777_619);
  }
  return (hash >>> 0).toString(36);
}

/** Serialized into the isolated document by the API; no generated script runs. */
export function previewRuntimeSource(options: RuntimeOptions): string {
  const encoded = JSON.stringify(options).replace(/</g, "\\u003c");
  // `installPreviewRuntime` deliberately closes over nothing, so its emitted
  // function body is the single executable payload injected into a preview.
  //
  // Under esbuild/tsx's dev transform (name-preservation), every named
  // function inside gets wrapped in a call to a synthesized `__name(fn,
  // "name")` helper hoisted to the *module's* top level — outside this one
  // function. `.toString()` only captures the function's own body, so that
  // helper is absent once it's extracted and run standalone, and the whole
  // script throws "__name is not defined" before it installs anything. Shim
  // it locally; a plain `tsc` build never emits these calls, so this is a
  // no-op there.
  return `function __name(fn){return fn}\n(${installPreviewRuntime.toString()})(${encoded});`;
}
