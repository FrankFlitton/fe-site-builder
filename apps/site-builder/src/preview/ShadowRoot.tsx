import { useLayoutEffect, useRef, useState, type ReactNode, type Ref } from "react";
import { createPortal } from "react-dom";

interface ShadowRootProps {
  children: ReactNode;
  styles?: string;
  hostRef?: Ref<HTMLDivElement>;
}

/**
 * Renders `children` inside an open shadow root attached to a host div.
 * This isolates the generated site's CSS from the builder UI (Tailwind/
 * shadcn) and vice versa: no selector from either side can cross the
 * boundary, so a `button { all: unset }` reset in the generated page
 * can never leak out and break the chat UI, and Tailwind's base layer
 * can never leak in and restyle generated markup.
 */
export function ShadowRoot({ children, styles, hostRef: externalHostRef }: ShadowRootProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [container, setContainer] = useState<HTMLElement | null>(null);

  useLayoutEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const root = host.shadowRoot ?? host.attachShadow({ mode: "open" });
    root.innerHTML = "";

    const styleEl = document.createElement("style");
    styleEl.textContent = styles ?? "";
    root.appendChild(styleEl);

    const mountPoint = document.createElement("div");
    mountPoint.className = "shadow-preview-root";
    root.appendChild(mountPoint);
    setContainer(mountPoint);
  }, [styles]);

  return (
    <div
      ref={(node) => {
        hostRef.current = node;
        if (typeof externalHostRef === "function") externalHostRef(node);
        else if (externalHostRef) externalHostRef.current = node;
      }}
      data-testid="shadow-preview-host"
      className="h-full w-full"
    >
      {container ? createPortal(children, container) : null}
    </div>
  );
}
