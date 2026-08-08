// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { acceptPreviewMessage, installPreviewRuntime, previewRuntimeSource } from "./index";

describe("preview runtime", () => {
  it("serializes safe runtime options", () => {
    const source = previewRuntimeSource({ pageId: "home", parentOrigin: "https://builder.test", pages: [{ id: "contact", path: "/contact" }] });
    expect(source).toContain("sitebuilder:ready");
    expect(source).toContain("sitebuilderSelected");
    expect(source).toContain("/contact");
  });

  it("rejects events from another source or origin", () => {
    const frame = { contentWindow: null } as unknown as HTMLIFrameElement;
    expect(acceptPreviewMessage({ origin: "https://wrong.test", source: null, data: { type: "sitebuilder:ready", pageId: "home" } } as unknown as MessageEvent, frame, "https://builder.test")).toBeUndefined();
  });

  it("highlights a selection and commits a double-clicked rich-text edit", () => {
    document.body.innerHTML = '<p data-builder-id="headline">Before</p>';
    const postMessage = vi.spyOn(window, "postMessage").mockImplementation(() => undefined);
    const stop = installPreviewRuntime({ pageId: "home", parentOrigin: "https://builder.test" });
    const headline = document.querySelector<HTMLElement>("[data-builder-id='headline']")!;

    headline.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(headline.dataset.sitebuilderSelected).toBe("true");
    expect(postMessage).toHaveBeenCalledWith(expect.objectContaining({
      type: "sitebuilder:select",
      ids: ["headline"],
      items: [expect.objectContaining({ id: "headline", label: "Before", textEditable: true })],
    }), "https://builder.test");
    headline.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
    headline.innerHTML = "After <strong>this</strong>";
    headline.dispatchEvent(new FocusEvent("blur"));

    expect(postMessage).toHaveBeenCalledWith(expect.objectContaining({ type: "sitebuilder:edit-html", id: "headline", html: "After <strong>this</strong>" }), "https://builder.test");
    stop();
    postMessage.mockRestore();
  });

  it("navigates an ordinary menu link and reserves modified clicks for selection", () => {
    document.body.innerHTML = '<a href="/contact" data-builder-id="contact-link">Contact</a>';
    const postMessage = vi.spyOn(window, "postMessage").mockImplementation(() => undefined);
    const stop = installPreviewRuntime({ pageId: "home", parentOrigin: "https://builder.test", pages: [{ id: "contact", path: "/contact" }] });
    const link = document.querySelector<HTMLAnchorElement>("a")!;

    link.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    expect(postMessage).toHaveBeenCalledWith({ type: "sitebuilder:navigate", pageId: "contact" }, "https://builder.test");

    link.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, shiftKey: true }));
    expect(link.dataset.sitebuilderSelected).toBe("true");
    stop();
    postMessage.mockRestore();
  });

  it("leaves the page interactive when edit mode is off", () => {
    document.body.innerHTML = '<button data-builder-id="cta">Book now</button>';
    const postMessage = vi.spyOn(window, "postMessage").mockImplementation(() => undefined);
    const stop = installPreviewRuntime({ pageId: "home", parentOrigin: "https://builder.test" });
    window.dispatchEvent(new MessageEvent("message", { source: window.parent, data: { type: "sitebuilder:set-edit-mode", active: false } }));
    postMessage.mockClear();

    document.querySelector<HTMLButtonElement>("button")!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    expect(postMessage).not.toHaveBeenCalledWith(expect.objectContaining({ type: "sitebuilder:select", ids: ["cta"] }), "https://builder.test");
    stop();
    postMessage.mockRestore();
  });
});
