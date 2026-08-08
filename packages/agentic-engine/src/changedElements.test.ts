import { describe, expect, it } from "vitest";
import { load } from "cheerio";
import { injectBuilderIds } from "./builderIds";
import { diffChangedElementIds } from "./changedElements";

/** Looks up the builder id assigned to the first element matching `selector`. */
function idFor(html: string, selector: string): string {
  const $ = load(html);
  const id = $(selector).first().attr("data-builder-id");
  if (!id) throw new Error(`No builder id for ${selector} in fixture`);
  return id;
}

describe("diffChangedElementIds", () => {
  it("flags a newly added element without flagging its unchanged ancestor or unchanged siblings", () => {
    const old = injectBuilderIds("<main><h1>Hello</h1></main>", "page");
    const updated = injectBuilderIds("<main><h1>Hello</h1><p>World</p></main>", "page");

    const changed = diffChangedElementIds(old, updated);

    expect(changed).toEqual([idFor(updated, "p")]);
  });

  it("flags a changed leaf's text without cascading to its ancestors", () => {
    const old = injectBuilderIds(
      "<main><section><h2>Old headline</h2><p>Body text</p></section></main>",
      "page",
    );
    const updated = injectBuilderIds(
      "<main><section><h2>New headline</h2><p>Body text</p></section></main>",
      "page",
    );

    const changed = diffChangedElementIds(old, updated);

    expect(changed).toEqual([idFor(updated, "h2")]);
  });

  it("does not flag an element whose signature is byte-identical between revisions", () => {
    const html = injectBuilderIds("<main><p>Untouched</p></main>", "page");

    expect(diffChangedElementIds(html, html)).toEqual([]);
  });

  it("collapses a change to its topmost changed ancestor instead of reporting both", () => {
    const old = injectBuilderIds('<main><div class="card"><p>A</p></div></main>', "page");
    const updated = injectBuilderIds('<main><div class="card featured"><p>B</p></div></main>', "page");

    const changed = diffChangedElementIds(old, updated);

    // Both the div (attribute changed) and the p (text changed) independently
    // qualify, but the div is an ancestor of the p — only the topmost is kept.
    expect(changed).toEqual([idFor(updated, "div")]);
  });

  it("ignores whitespace-only formatting differences", () => {
    const old = injectBuilderIds("<main><p>Hello world</p></main>", "page");
    const updated = injectBuilderIds("<main><p>\n  Hello   world\n</p></main>", "page");

    expect(diffChangedElementIds(old, updated)).toEqual([]);
  });

  // Documents a known, accepted limitation (see the docstring on
  // diffChangedElementIds): builder ids are a hash of each element's
  // tag+sibling-index path, not stable across sibling insertion, so
  // inserting a new sibling makes every later, otherwise-untouched sibling
  // appear "changed" too.
  it("false-flags later siblings after an insertion, as a known limitation", () => {
    const old = injectBuilderIds("<main><p>First</p><p>Second</p></main>", "page");
    const updated = injectBuilderIds(
      "<main><p>Inserted</p><p>First</p><p>Second</p></main>",
      "page",
    );

    const changed = diffChangedElementIds(old, updated);

    expect(new Set(changed)).toEqual(
      new Set(["Inserted", "First", "Second"].map((text) => idFor(updated, `p:contains("${text}")`))),
    );
  });
});
