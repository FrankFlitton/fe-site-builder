import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { createEmptySite } from "@fe-site-builder/schema";
import { SiteRenderer } from "./SiteRenderer";

describe("SiteRenderer", () => {
  it("renders page content inside an isolated shadow root, not the light DOM", () => {
    const site = createEmptySite("s1");
    site.pages[0]!.sections = [
      {
        id: "hero",
        type: "section",
        children: [{ id: "hero-h", type: "heading", props: { text: "Hello there" } }],
      },
    ];

    render(<SiteRenderer site={site} />);

    expect(screen.queryByText("Hello there")).not.toBeInTheDocument();

    const host = screen.getByTestId("shadow-preview-host");
    expect(host.shadowRoot).not.toBeNull();
    expect(host.shadowRoot!.textContent).toContain("Hello there");
    expect(host.shadowRoot!.querySelector("#hero-h")?.tagName).toBe("H2");
  });

  it("cascades theme overrides onto descendants via data attributes", () => {
    const site = createEmptySite("s1");
    site.pages[0]!.sections = [
      {
        id: "hero",
        type: "section",
        theme: { appearance: "inverted", palette: "accent" },
        children: [{ id: "hero-h", type: "heading", props: { text: "Hi" } }],
      },
      { id: "footer", type: "section" },
    ];

    render(<SiteRenderer site={site} />);
    const root = screen.getByTestId("shadow-preview-host").shadowRoot!;

    const hero = root.querySelector("#hero")!;
    expect(hero.getAttribute("data-appearance")).toBe("inverted");
    expect(hero.getAttribute("data-palette")).toBe("accent");

    // Overrides inherit to descendants...
    const heroHeading = root.querySelector("#hero-h")!;
    expect(heroHeading.getAttribute("data-appearance")).toBe("inverted");

    // ...but not to unrelated siblings.
    const footer = root.querySelector("#footer")!;
    expect(footer.getAttribute("data-appearance")).toBe("light");
  });

  it("renders escape-hatch nodes as raw HTML scoped to the node id", () => {
    const site = createEmptySite("s1");
    site.pages[0]!.sections = [
      {
        id: "custom",
        type: "section",
        escape: { html: '<span class="widget">Widget</span>', css: "#custom { color: red; }" },
      },
    ];

    render(<SiteRenderer site={site} />);
    const root = screen.getByTestId("shadow-preview-host").shadowRoot!;

    expect(root.querySelector(".widget")?.textContent).toBe("Widget");
    expect(
      root.querySelector(".shadow-preview-root style")?.textContent,
    ).toContain("#custom");
  });
});
