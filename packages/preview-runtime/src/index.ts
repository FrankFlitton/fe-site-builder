import { isPreviewRuntimeEvent, type PreviewRuntimeEvent } from "@fe-site-builder/schema";

export type RuntimeOptions = { pageId: string; parentOrigin: string; theme?: Record<string, string>; pages?: Array<{ id: string; path: string }> };

function post(options: RuntimeOptions, event: PreviewRuntimeEvent): void {
  window.parent.postMessage(event, options.parentOrigin);
}

function closestBuilderNode(target: EventTarget | null): HTMLElement | null {
  return target instanceof Element ? target.closest<HTMLElement>("[data-builder-id]") : null;
}

/** Installs the sole allowed executable behavior in agent-authored previews. */
export function installPreviewRuntime(options: RuntimeOptions): () => void {
  const selection = new Set<string>();
  for (const [token, value] of Object.entries(options.theme ?? {})) {
    if (/^--[A-Za-z0-9-_]+$/.test(token)) document.documentElement.style.setProperty(token, value);
  }
  document.documentElement.dataset.sitebuilderRuntime = "ready";
  const selectionStyle = document.createElement("style");
  selectionStyle.dataset.sitebuilderRuntime = "selection";
  selectionStyle.textContent = "[data-builder-id][data-sitebuilder-selected]{outline:2px solid #2563eb!important;outline-offset:3px;box-shadow:0 0 0 4px rgb(37 99 235 / .14)!important}";
  document.head.append(selectionStyle);
  const syncSelection = () => {
    document.querySelectorAll<HTMLElement>("[data-builder-id]").forEach((node) => {
      if (selection.has(node.dataset.builderId ?? "")) node.dataset.sitebuilderSelected = "true";
      else delete node.dataset.sitebuilderSelected;
    });
  };
  post(options, { type: "sitebuilder:ready", pageId: options.pageId });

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
      post(options, { type: "sitebuilder:select", ids: [...selection] });
      return;
    }
    const navigation = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-sitebuilder-page]") : null;
    const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href]") : null;
    const destination = navigation?.dataset.sitebuilderPage
      ?? (link ? options.pages?.find((page) => page.path === new URL(link.href, location.href).pathname)?.id : undefined);
    if (destination) {
      event.preventDefault();
      post(options, { type: "sitebuilder:navigate", pageId: destination });
      return;
    }
    const form = event.target instanceof Element ? event.target.closest<HTMLFormElement>("form[data-sitebuilder-form]") : null;
    if (form) {
      event.preventDefault();
      const values: Record<string, string> = {};
      new FormData(form).forEach((value, key) => { values[key] = typeof value === "string" ? value : value.name; });
      post(options, { type: "sitebuilder:form-submit", formId: form.dataset.sitebuilderForm || form.id || "form", values });
    }
  };
  document.addEventListener("click", onClick, true);
  return () => { document.removeEventListener("click", onClick, true); selectionStyle.remove(); };
}

/** Parent-side guard: do not accept messages from another iframe or origin. */
export function acceptPreviewMessage(event: MessageEvent, frame: HTMLIFrameElement, expectedOrigin: string): PreviewRuntimeEvent | undefined {
  if (event.origin !== expectedOrigin || event.source !== frame.contentWindow || !isPreviewRuntimeEvent(event.data)) return undefined;
  return event.data;
}

/** Serialized into the isolated document by the API; no generated script runs. */
export function previewRuntimeSource(options: RuntimeOptions): string {
  const encoded = JSON.stringify(options).replace(/</g, "\\u003c");
  // Keep this self-contained: serialized code must not retain module closures.
  return `(()=>{const o=${encoded},post=e=>parent.postMessage(e,o.parentOrigin),selected=new Set,sync=()=>document.querySelectorAll("[data-builder-id]").forEach(n=>{selected.has(n.dataset.builderId)?n.dataset.sitebuilderSelected="true":delete n.dataset.sitebuilderSelected});for(const[k,v]of Object.entries(o.theme||{})){if(/^--[A-Za-z0-9-_]+$/.test(k))document.documentElement.style.setProperty(k,v)}const s=document.createElement("style");s.textContent="[data-builder-id][data-sitebuilder-selected]{outline:2px solid #2563eb!important;outline-offset:3px;box-shadow:0 0 0 4px rgb(37 99 235 / .14)!important}";document.head.append(s);document.documentElement.dataset.sitebuilderRuntime="ready";post({type:"sitebuilder:ready",pageId:o.pageId});document.addEventListener("click",e=>{const node=e.target instanceof Element?e.target.closest("[data-builder-id]"):null;if(node){e.preventDefault();const id=node.dataset.builderId;if(e.shiftKey||e.metaKey||e.ctrlKey)selected.has(id)?selected.delete(id):selected.add(id);else{selected.clear();selected.add(id)}sync();post({type:"sitebuilder:select",ids:[...selected]});return}const nav=e.target instanceof Element?e.target.closest("[data-sitebuilder-page]"):null,link=e.target instanceof Element?e.target.closest("a[href]"):null,destination=nav?.dataset.sitebuilderPage||(link&&(o.pages||[]).find(p=>p.path===new URL(link.href,location.href).pathname)?.id);if(destination){e.preventDefault();post({type:"sitebuilder:navigate",pageId:destination});return}const form=e.target instanceof Element?e.target.closest("form[data-sitebuilder-form]"):null;if(form){e.preventDefault();const values={};new FormData(form).forEach((v,k)=>{values[k]=typeof v==="string"?v:v.name});post({type:"sitebuilder:form-submit",formId:form.dataset.sitebuilderForm||form.id||"form",values})}},true)})();`;
}
