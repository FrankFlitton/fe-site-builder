import { describe, expect, it } from "vitest";
import { acceptPreviewMessage, previewRuntimeSource } from "./index";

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
});
