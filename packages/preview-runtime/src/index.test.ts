// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { builderIdHash as schemaBuilderIdHash } from "@fe-site-builder/schema";
import { acceptPreviewMessage, builderIdHashForParityTesting, installPreviewRuntime, previewRuntimeSource } from "./index";

describe("builderIdHashForParityTesting", () => {
  it("matches packages/schema's builderIdHash — installPreviewRuntime must keep its own inline copy in sync with this one", () => {
    for (const input of ["", "home:main:0/section:0", "menu:html:-1/body:0/article:0"]) {
      expect(builderIdHashForParityTesting(input)).toBe(schemaBuilderIdHash(input));
    }
  });
});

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
    window.dispatchEvent(new MessageEvent("message", { source: window.parent, data: { type: "sitebuilder:set-edit-mode", active: true } }));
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

  it("clears a local selection on Escape without forwarding, but hands off to the parent once there's nothing left locally", () => {
    document.body.innerHTML = '<p data-builder-id="headline">Before</p>';
    const postMessage = vi.spyOn(window, "postMessage").mockImplementation(() => undefined);
    const stop = installPreviewRuntime({ pageId: "home", parentOrigin: "https://builder.test" });
    window.dispatchEvent(new MessageEvent("message", { source: window.parent, data: { type: "sitebuilder:set-edit-mode", active: true } }));
    const headline = document.querySelector<HTMLElement>("[data-builder-id='headline']")!;
    headline.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    postMessage.mockClear();

    // A selection exists locally — Escape clears it here and does not hand off.
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(postMessage).toHaveBeenCalledWith(expect.objectContaining({ type: "sitebuilder:select", ids: [] }), "https://builder.test");
    expect(postMessage).not.toHaveBeenCalledWith(expect.objectContaining({ type: "sitebuilder:escape" }), "https://builder.test");
    postMessage.mockClear();

    // Nothing left locally — the next Escape (e.g. focus still inside the
    // iframe, which never sees a parent-window keydown) hands off instead.
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(postMessage).toHaveBeenCalledWith({ type: "sitebuilder:escape" }, "https://builder.test");
    stop();
    postMessage.mockRestore();
  });

  it("navigates an ordinary menu link when embedded, and reserves modified clicks for selection", () => {
    document.body.innerHTML = '<a href="/contact" data-builder-id="contact-link">Contact</a>';
    // Fake a real parent frame — this is the one behavior that only fires
    // when a parent is actually there to receive the navigate message.
    const fakeParent = { postMessage: vi.fn() } as unknown as Window;
    Object.defineProperty(window, "parent", { value: fakeParent, configurable: true });
    const stop = installPreviewRuntime({ pageId: "home", parentOrigin: "https://builder.test", pages: [{ id: "contact", path: "/contact" }] });
    const link = document.querySelector<HTMLAnchorElement>("a")!;

    link.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    expect(fakeParent.postMessage).toHaveBeenCalledWith({ type: "sitebuilder:navigate", pageId: "contact" }, "https://builder.test");

    window.dispatchEvent(new MessageEvent("message", { source: fakeParent, data: { type: "sitebuilder:set-edit-mode", active: true } }));
    link.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, shiftKey: true }));
    expect(link.dataset.sitebuilderSelected).toBe("true");
    stop();
    Object.defineProperty(window, "parent", { value: window, configurable: true });
  });

  it("leaves an ordinary menu link to navigate on its own when opened standalone", () => {
    document.body.innerHTML = '<a href="/contact" data-builder-id="contact-link">Contact</a>';
    const postMessage = vi.spyOn(window, "postMessage").mockImplementation(() => undefined);
    // window.parent === window here, exactly like a preview opened directly
    // in a tab rather than embedded in the builder's <iframe>.
    const stop = installPreviewRuntime({ pageId: "home", parentOrigin: "https://builder.test", pages: [{ id: "contact", path: "/contact" }] });
    const link = document.querySelector<HTMLAnchorElement>("a")!;

    const event = new MouseEvent("click", { bubbles: true, cancelable: true });
    link.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
    expect(postMessage).not.toHaveBeenCalledWith(expect.objectContaining({ type: "sitebuilder:navigate" }), "https://builder.test");
    stop();
    postMessage.mockRestore();
  });

  it("leaves the page interactive by default, until the parent frame turns edit mode on", () => {
    document.body.innerHTML = '<button data-builder-id="cta">Book now</button>';
    const postMessage = vi.spyOn(window, "postMessage").mockImplementation(() => undefined);
    // No "sitebuilder:set-edit-mode" message at all — this is what a preview
    // opened standalone (no builder parent to send one) sees forever.
    const stop = installPreviewRuntime({ pageId: "home", parentOrigin: "https://builder.test" });

    document.querySelector<HTMLButtonElement>("button")!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    expect(postMessage).not.toHaveBeenCalledWith(expect.objectContaining({ type: "sitebuilder:select", ids: ["cta"] }), "https://builder.test");
    stop();
    postMessage.mockRestore();
  });

  it("backfills deterministic builder IDs for legacy card content", () => {
    document.body.innerHTML = '<article class="card"><h3>Blueberry muffin</h3><p>Fresh today</p><button>Order</button></article>';
    const stop = installPreviewRuntime({ pageId: "menu", parentOrigin: "https://builder.test" });

    const ids = [...document.querySelectorAll<HTMLElement>("article, h3, p, button")].map((node) => node.dataset.builderId);
    expect(ids).toHaveLength(4);
    expect(ids.every((id) => id?.startsWith("builder-"))).toBe(true);
    expect(new Set(ids).size).toBe(ids.length);
    stop();
  });

  it("emits an after-title move when a card button is dropped below its title", () => {
    document.body.innerHTML = '<div class="featured-card" data-builder-id="featured-card"><h3 data-builder-id="featured-card-title">Back to School Season is Here!</h3><p data-builder-id="featured-card-text">Announcement</p><a data-builder-id="learn-more" href="/back-to-school">Learn More</a></div>';
    const fakeParent = { postMessage: vi.fn() } as unknown as Window;
    Object.defineProperty(window, "parent", { value: fakeParent, configurable: true });
    const stop = installPreviewRuntime({ pageId: "home", parentOrigin: "https://builder.test" });
    window.dispatchEvent(new MessageEvent("message", { source: fakeParent, data: { type: "sitebuilder:set-edit-mode", active: true } }));
    const title = document.querySelector<HTMLElement>("[data-builder-id='featured-card-title']")!;
    const button = document.querySelector<HTMLElement>("[data-builder-id='learn-more']")!;

    button.dispatchEvent(new Event("dragstart", { bubbles: true, cancelable: true }));
    title.dispatchEvent(new Event("dragover", { bubbles: true, cancelable: true }));
    title.dispatchEvent(new Event("drop", { bubbles: true, cancelable: true }));

    expect((fakeParent.postMessage as ReturnType<typeof vi.fn>)).toHaveBeenCalledWith({
      type: "sitebuilder:move",
      ids: ["learn-more"],
      targetId: "featured-card-title",
      position: "after",
      scrollY: 0,
    }, "https://builder.test");
    stop();
    Object.defineProperty(window, "parent", { value: window, configurable: true });
  });

  it("marquee-drags to select multiple top-level nodes, and swallows the trailing click", () => {
    document.body.innerHTML = '<div data-builder-id="card-a">A</div><div data-builder-id="card-b">B</div><div data-builder-id="card-c">C</div>';
    const rects: Record<string, DOMRect> = {
      "card-a": { left: 0, top: 0, right: 100, bottom: 100 } as DOMRect,
      "card-b": { left: 150, top: 0, right: 250, bottom: 100 } as DOMRect,
      "card-c": { left: 400, top: 0, right: 500, bottom: 100 } as DOMRect,
    };
    for (const [id, rect] of Object.entries(rects)) {
      vi.spyOn(document.querySelector<HTMLElement>(`[data-builder-id="${id}"]`)!, "getBoundingClientRect").mockReturnValue(rect);
    }
    const postMessage = vi.spyOn(window, "postMessage").mockImplementation(() => undefined);
    const stop = installPreviewRuntime({ pageId: "home", parentOrigin: "https://builder.test" });
    window.dispatchEvent(new MessageEvent("message", { source: window.parent, data: { type: "sitebuilder:set-edit-mode", active: true } }));

    // Starts on empty space (document.body carries no builder id), so no
    // modifier is needed — a plain drag on a decorated node would instead be
    // the block-reorder gesture from onDragStart.
    document.body.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, clientX: -10, clientY: -10 }));
    document.body.dispatchEvent(new MouseEvent("mousemove", { bubbles: true, cancelable: true, clientX: 300, clientY: 50 }));
    expect(postMessage).toHaveBeenCalledWith(expect.objectContaining({ type: "sitebuilder:select", ids: ["card-a", "card-b"] }), "https://builder.test");

    postMessage.mockClear();
    document.body.dispatchEvent(new MouseEvent("mouseup", { bubbles: true, cancelable: true, clientX: 300, clientY: 50 }));
    // The browser fires a trailing "click" after mouseup even though the
    // gesture was a drag; onClick must consume it rather than re-toggling
    // whatever ended up under the pointer.
    document.body.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, clientX: 300, clientY: 50 }));
    expect(postMessage).not.toHaveBeenCalled();
    stop();
    postMessage.mockRestore();
  });

  it("turns edit mode back off on the parent's command", () => {
    document.body.innerHTML = '<button data-builder-id="cta">Book now</button>';
    const postMessage = vi.spyOn(window, "postMessage").mockImplementation(() => undefined);
    const stop = installPreviewRuntime({ pageId: "home", parentOrigin: "https://builder.test" });
    window.dispatchEvent(new MessageEvent("message", { source: window.parent, data: { type: "sitebuilder:set-edit-mode", active: true } }));
    window.dispatchEvent(new MessageEvent("message", { source: window.parent, data: { type: "sitebuilder:set-edit-mode", active: false } }));
    postMessage.mockClear();

    document.querySelector<HTMLButtonElement>("button")!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    expect(postMessage).not.toHaveBeenCalledWith(expect.objectContaining({ type: "sitebuilder:select", ids: ["cta"] }), "https://builder.test");
    stop();
    postMessage.mockRestore();
  });

  it("flashes changed elements on the parent's command, then clears the attribute after the timeout", () => {
    vi.useFakeTimers();
    document.body.innerHTML = '<h1 data-builder-id="headline">Hello</h1><p data-builder-id="body">World</p>';
    const stop = installPreviewRuntime({ pageId: "home", parentOrigin: "https://builder.test" });
    const headline = document.querySelector<HTMLElement>("[data-builder-id='headline']")!;
    const body = document.querySelector<HTMLElement>("[data-builder-id='body']")!;

    window.dispatchEvent(new MessageEvent("message", {
      source: window.parent,
      data: { type: "sitebuilder:highlight-changed", ids: ["headline"] },
    }));

    expect(headline.dataset.sitebuilderChanged).toBe("true");
    expect(body.dataset.sitebuilderChanged).toBeUndefined();

    vi.advanceTimersByTime(1_400);
    expect(headline.dataset.sitebuilderChanged).toBeUndefined();

    stop();
    vi.useRealTimers();
  });
});
