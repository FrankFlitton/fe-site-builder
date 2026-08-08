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
    headline.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
    headline.innerHTML = "After <strong>this</strong>";
    headline.dispatchEvent(new FocusEvent("blur"));

    expect(postMessage).toHaveBeenCalledWith(expect.objectContaining({ type: "sitebuilder:edit-html", id: "headline", html: "After <strong>this</strong>" }), "https://builder.test");
    stop();
    postMessage.mockRestore();
  });
});
