import {
  applyBrandPalette,
  applyThemeAppearance,
  mergeThemes,
  type SiteDocument,
} from "@fe-site-builder/schema";
import type { Ref } from "react";
import { useBrandStore } from "@/store/brandStore";
import { ShadowRoot } from "./ShadowRoot";
import { previewBaseStyles } from "./preview-styles";
import { getSectionComponent } from "./sections";
import { themeToCssVars, themeToDataAttrs } from "./themeStyle";

interface SiteRendererProps {
  site: SiteDocument;
  pageId?: string;
  hostRef?: Ref<HTMLDivElement>;
  editingSectionId?: string | null;
  onTextChange?: (sectionId: string, path: string, value: string) => void;
}

/** Renders the active page of a SiteDocument into a sandboxed shadow root. */
export function SiteRenderer({ site, pageId, hostRef, editingSectionId, onTextChange }: SiteRendererProps) {
  const brandPalette = useBrandStore((state) => state.profile.palette);
  const page = site.pages.find((p) => p.id === pageId) ?? site.pages[0];
  // Explicit visual choices cascade from the global base into a page and
  // then its sections. The brand palette is the shared starting point;
  // later overrides are intentional local decisions, not accidental leaks.
  const pageTheme = mergeThemes(
    applyBrandPalette(site.theme, brandPalette),
    site.themeOverride,
    page?.theme,
  );
  const pageAppearance = page?.theme?.appearance;

  return (
    <ShadowRoot styles={previewBaseStyles} hostRef={hostRef}>
      <div
        className="pv-page"
        style={themeToCssVars(applyThemeAppearance(pageTheme, pageAppearance))}
        {...themeToDataAttrs(pageTheme)}
      >
        {page?.sections.map((section) => {
          const sectionTheme = applyThemeAppearance(
            mergeThemes(pageTheme, section.theme),
            section.theme?.appearance ?? pageAppearance,
          );
          const Component = getSectionComponent(section.kind, section.variant);
          return (
            <section
              key={section.id}
              id={section.id}
              className="pv-node pv-section"
              style={themeToCssVars(sectionTheme)}
              {...themeToDataAttrs(sectionTheme)}
            >
              {Component ? (
                <Component
                  content={section.content}
                  editable={editingSectionId === section.id}
                  onTextChange={(path, value) => onTextChange?.(section.id, path, value)}
                />
              ) : (
                <div className="pv-unknown-section">
                  Unknown section: {section.kind}/{section.variant}
                </div>
              )}
            </section>
          );
        })}
      </div>
    </ShadowRoot>
  );
}
