import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createEmptySite, type SectionNode } from "@fe-site-builder/schema";
import { useBrandStore } from "@/store/brandStore";
import { SiteRenderer } from "./SiteRenderer";

function withSections(sections: SectionNode[]) {
  const site = createEmptySite("s1");
  site.pages[0]!.sections = sections;
  return site;
}

beforeEach(() => {
  localStorage.clear();
  useBrandStore.setState({ profile: {} });
});

describe("SiteRenderer", () => {
  it("uses the brand palette as the base action color when no explicit override is set", () => {
    useBrandStore.getState().setField("palette", { primary: "#ff00ff" });
    const site = withSections([
      { id: "hero", kind: "hero", variant: "centered-poster", content: { headline: "Hi" } },
    ]);

    render(<SiteRenderer site={site} />);
    const hero = screen.getByTestId("shadow-preview-host").shadowRoot!.querySelector(
      "#hero",
    ) as HTMLElement;

    expect(hero.style.getPropertyValue("--color-action-primary")).toBe("#ff00ff");
  });

  it("lets an explicit global theme override win over the brand palette", () => {
    useBrandStore.getState().setField("palette", { primary: "#ff00ff" });
    const site = withSections([
      { id: "hero", kind: "hero", variant: "centered-poster", content: { headline: "Hi" } },
    ]);
    site.themeOverride = { color: { actionPrimary: "#B91C1C", actionPrimaryText: "#FFF" } };

    render(<SiteRenderer site={site} />);
    const hero = screen.getByTestId("shadow-preview-host").shadowRoot!.querySelector(
      "#hero",
    ) as HTMLElement;

    expect(hero.style.getPropertyValue("--color-action-primary")).toBe("#B91C1C");
  });

  it("resolves an inverted section to a strong surface and inverse copy", () => {
    const site = withSections([
      {
        id: "cta",
        kind: "cta",
        variant: "dark-band",
        content: { headline: "Ready?", ctaLabel: "Start now" },
        theme: { appearance: "inverted" },
      },
    ]);

    render(<SiteRenderer site={site} />);
    const cta = screen.getByTestId("shadow-preview-host").shadowRoot!.querySelector("#cta") as HTMLElement;

    expect(cta.style.getPropertyValue("--color-surface-default")).toBe(site.theme.color.surfaceStrong);
    expect(cta.style.getPropertyValue("--color-content-primary")).toBe(site.theme.color.contentInverse);
  });

  it("renders page content inside an isolated shadow root, not the light DOM", () => {
    const site = withSections([
      { id: "hero", kind: "hero", variant: "centered-poster", content: { headline: "Hello there" } },
    ]);

    render(<SiteRenderer site={site} />);

    expect(screen.queryByText("Hello there")).not.toBeInTheDocument();

    const host = screen.getByTestId("shadow-preview-host");
    expect(host.shadowRoot).not.toBeNull();
    expect(host.shadowRoot!.textContent).toContain("Hello there");
    expect(host.shadowRoot!.querySelector("#hero h1")?.tagName).toBe("H1");
  });

  it("resolves a section's theme override into real CSS custom properties, cascading but not leaking to siblings", () => {
    const site = withSections([
      {
        id: "hero",
        kind: "hero",
        variant: "centered-poster",
        content: { headline: "Hi" },
        theme: { color: { actionPrimary: "#ff0000" } },
      },
      { id: "footer", kind: "footer", variant: "simple", content: { companyName: "Acme" } },
    ]);

    render(<SiteRenderer site={site} />);
    const root = screen.getByTestId("shadow-preview-host").shadowRoot!;

    const hero = root.querySelector("#hero") as HTMLElement;
    const footer = root.querySelector("#footer") as HTMLElement;
    expect(hero.style.getPropertyValue("--color-action-primary")).toBe("#ff0000");
    expect(footer.style.getPropertyValue("--color-action-primary")).not.toBe("#ff0000");
  });

  it("renders a graceful fallback for an unregistered kind/variant combination", () => {
    const site = withSections([
      { id: "mystery", kind: "hero", variant: "not-a-real-variant", content: {} },
    ]);

    render(<SiteRenderer site={site} />);
    const root = screen.getByTestId("shadow-preview-host").shadowRoot!;
    expect(root.querySelector(".pv-unknown-section")?.textContent).toContain(
      "hero/not-a-real-variant",
    );
  });

  it("renders services list items", () => {
    const site = withSections([
      {
        id: "services",
        kind: "services",
        variant: "icon-grid",
        content: {
          heading: "What we offer",
          items: [{ title: "Fast", description: "Very fast" }],
        },
      },
    ]);

    render(<SiteRenderer site={site} />);
    const root = screen.getByTestId("shadow-preview-host").shadowRoot!;
    expect(root.querySelector(".pv-service-title")?.textContent).toBe("Fast");
  });

  it("makes every visible services field directly editable for the selected section", () => {
    const onTextChange = vi.fn();
    const site = withSections([
      {
        id: "services",
        kind: "services",
        variant: "icon-grid",
        content: { heading: "What we offer", items: [{ title: "Fast", description: "Very fast" }] },
      },
    ]);

    render(<SiteRenderer site={site} editingSectionId="services" onTextChange={onTextChange} />);
    const root = screen.getByTestId("shadow-preview-host").shadowRoot!;
    const title = root.querySelector(".pv-service-title [data-inline-editor]") as HTMLElement;
    const description = root.querySelector(".pv-text [data-inline-editor]") as HTMLElement;
    expect(title.getAttribute("contenteditable")).toBe("true");
    expect(description.getAttribute("contenteditable")).toBe("true");
  });

  it("renders stock-photo credit links supplied by the stock-photo tool", () => {
    const site = withSections([
      {
        id: "hero",
        kind: "hero",
        variant: "split-image",
        content: {
          headline: "Hi",
          image: {
            src: "https://images.pexels.com/example",
            alt: "A sunlit florist studio",
            stockPhotoId: "pexels:example",
            credit: {
              provider: "Pexels",
              photographerName: "Ada Photographer",
              photographerUrl: "https://www.pexels.com/@ada",
              providerUrl: "https://www.pexels.com/photo/example",
            },
          },
        },
      },
    ]);

    render(<SiteRenderer site={site} />);
    const root = screen.getByTestId("shadow-preview-host").shadowRoot!;

    expect(root.querySelector(".pv-image-credit")?.textContent).toContain(
      "Photo by Ada Photographer on Pexels",
    );
    expect(root.querySelector(".pv-image-credit a")?.getAttribute("href")).toContain(
      "pexels.com/@ada",
    );
  });

  it("places split-hero imagery in its dedicated media column", () => {
    const site = withSections([
      {
        id: "hero",
        kind: "hero",
        variant: "split-image",
        content: {
          headline: "A considered headline",
          image: { src: "https://images.example.com/hero", alt: "Hero image" },
        },
      },
    ]);

    render(<SiteRenderer site={site} />);
    const root = screen.getByTestId("shadow-preview-host").shadowRoot!;

    expect(root.querySelector(".pv-hero-split > .pv-hero-copy")).not.toBeNull();
    expect(root.querySelector(".pv-hero-split > .pv-hero-media .pv-hero-image")).not.toBeNull();
  });

  it("renders the image without a credit line when the credit shape doesn't match, instead of breaking", () => {
    const site = withSections([
      {
        id: "hero",
        kind: "hero",
        variant: "split-image",
        content: {
          headline: "Hi",
          image: {
            src: "https://images.example.com/x",
            alt: "A florist studio",
            // Simulates a model that got the credit shape wrong.
            credit: { name: "Ada", platform: "Example" } as unknown as {
              provider: string;
              photographerName: string;
              photographerUrl: string;
              providerUrl: string;
            },
          },
        },
      },
    ]);

    render(<SiteRenderer site={site} />);
    const root = screen.getByTestId("shadow-preview-host").shadowRoot!;

    expect(root.querySelector("img")?.getAttribute("src")).toBe("https://images.example.com/x");
    expect(root.querySelector(".pv-image-credit")).toBeNull();
    expect(root.textContent).not.toContain("undefined");
  });
});
