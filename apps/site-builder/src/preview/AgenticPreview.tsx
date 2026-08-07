import { useEffect, useMemo, useRef, useState } from "react";
import { acceptPreviewMessage } from "@fe-site-builder/preview-runtime";
import type { AgenticArtifact, PreviewRuntimeEvent } from "@fe-site-builder/schema";

type Props = { chatId?: string; artifact?: AgenticArtifact };

const apiOrigin = import.meta.env.VITE_API_ORIGIN ?? "http://localhost:8787";

/** Cross-origin, script-sandboxed projection of a promoted static revision. */
export function AgenticPreview({ chatId, artifact }: Props) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [pageId, setPageId] = useState<string | undefined>(artifact?.revisions.at(-1)?.manifest.entryPageId);
  const [selection, setSelection] = useState<string[]>([]);
  const revision = artifact?.activeRevision;
  const page = artifact?.revisions.find((item) => item.revision === revision)?.manifest.pages.find((item) => item.id === pageId);
  const src = useMemo(() => chatId && revision && page ? `${apiOrigin}/preview/${encodeURIComponent(chatId)}/${revision}/${encodeURIComponent(page.id)}` : undefined, [chatId, page, revision]);

  useEffect(() => {
    const listener = (event: MessageEvent) => {
      if (!frame.current) return;
      // A script-only sandbox has an opaque (`null`) origin. Source identity
      // and the strict runtime event validator provide the other two checks.
      const message = acceptPreviewMessage(event, frame.current, "null");
      if (!message) return;
      handleRuntimeEvent(message);
    };
    const handleRuntimeEvent = (message: PreviewRuntimeEvent) => {
      if (message.type === "sitebuilder:select") setSelection(message.ids);
      if (message.type === "sitebuilder:navigate") setPageId(message.pageId);
      if (message.type === "sitebuilder:form-submit") window.alert(`Demo form submitted: ${message.formId}`);
    };
    window.addEventListener("message", listener);
    return () => window.removeEventListener("message", listener);
  }, []);

  if (!src || !page) return <div className="grid min-h-0 flex-1 place-items-center bg-muted/30 p-8 text-center text-sm text-muted-foreground">Agentic generation will appear here after the API promotes its first revision.</div>;
  return <div className="relative min-h-0 flex-1 bg-muted/30 p-4"><div className="mb-2 flex items-center gap-2 text-xs text-muted-foreground"><span>Page: {page.title}</span>{selection.length > 0 && <span>Selected: {selection.join(", ")}</span>}</div><iframe ref={frame} src={src} title={`Agentic preview: ${page.title}`} sandbox="allow-scripts allow-forms" className="h-full min-h-[480px] w-full border-0 bg-white shadow-sm" /></div>;
}
