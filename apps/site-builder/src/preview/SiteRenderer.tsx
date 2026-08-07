import {
  mergeThemes,
  type SiteDocument,
  type SiteNode,
  type ThemeOverride,
} from "@fe-site-builder/schema";
import { ShadowRoot } from "./ShadowRoot";
import { previewBaseStyles } from "./preview-styles";

function themeAttrs(theme: ReturnType<typeof mergeThemes>) {
  return {
    "data-palette": theme.palette,
    "data-appearance": theme.appearance,
    "data-density": theme.density,
    "data-radius": theme.radius,
    "data-typography": theme.typography,
  };
}

function NodeView({
  node,
  parentTheme,
}: {
  node: SiteNode;
  parentTheme: ThemeOverride;
}) {
  const theme = mergeThemes(parentTheme, node.theme);
  const attrs = themeAttrs(theme);

  if (node.escape) {
    return (
      <>
        {node.escape.css ? <style>{node.escape.css}</style> : null}
        <div
          id={node.id}
          {...attrs}
          className="pv-node pv-escape"
          dangerouslySetInnerHTML={{ __html: node.escape.html ?? "" }}
        />
      </>
    );
  }

  const children = node.children?.map((child) => (
    <NodeView key={child.id} node={child} parentTheme={theme} />
  ));

  switch (node.type) {
    case "section":
      return (
        <section id={node.id} {...attrs} className="pv-node pv-section">
          {children}
        </section>
      );
    case "heading":
      return (
        <h2 id={node.id} {...attrs} className="pv-node pv-heading">
          {String(node.props?.text ?? "")}
        </h2>
      );
    case "text":
      return (
        <p id={node.id} {...attrs} className="pv-node pv-text">
          {String(node.props?.text ?? "")}
        </p>
      );
    case "button":
      return (
        <button
          id={node.id}
          {...attrs}
          type="button"
          className="pv-node pv-button"
        >
          {String(node.props?.label ?? "Button")}
        </button>
      );
    case "image":
      return (
        <img
          id={node.id}
          {...attrs}
          className="pv-node pv-image"
          src={String(node.props?.src ?? "")}
          alt={String(node.props?.alt ?? "")}
        />
      );
    default:
      return (
        <div id={node.id} {...attrs} className="pv-node pv-container">
          {children}
        </div>
      );
  }
}

interface SiteRendererProps {
  site: SiteDocument;
  pageId?: string;
}

/** Renders the active page of a SiteDocument into a sandboxed shadow root. */
export function SiteRenderer({ site, pageId }: SiteRendererProps) {
  const page = site.pages.find((p) => p.id === pageId) ?? site.pages[0];
  const pageTheme = mergeThemes(site.theme, page?.theme);

  return (
    <ShadowRoot styles={previewBaseStyles}>
      <div className="pv-page" {...themeAttrs(pageTheme)}>
        {page?.sections.map((section) => (
          <NodeView key={section.id} node={section} parentTheme={pageTheme} />
        ))}
      </div>
    </ShadowRoot>
  );
}
