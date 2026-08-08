import { describe, expect, it, vi } from "vitest";
import { runGeneration, type RunGenerationDeps } from "./runGeneration";
import type { SectionNode } from "@fe-site-builder/schema";
import type { ThemePatch } from "@/llm/parseSectionStream";
import type { GenerationEventInput } from "@/chat/generationEvents";
import type { StreamChatChunk } from "@/llm/client";

function section(id: string): SectionNode {
  return { id, kind: "hero", variant: "centered-poster", content: { headline: id } };
}

/** A stream that yields whole stream-item JSON strings as content chunks, one per chunk, optionally throwing once all of them are out. */
function fakeStream(items: unknown[], andThenThrow = false) {
  return (_signal: AbortSignal): AsyncIterable<StreamChatChunk> => ({
    async *[Symbol.asyncIterator]() {
      for (const item of items) {
        yield { type: "content", text: JSON.stringify(item) };
      }
      if (andThenThrow) throw new Error("stream broke");
    },
  });
}

function makeDeps(overrides: Partial<RunGenerationDeps> = {}): {
  deps: RunGenerationDeps;
  applied: SectionNode[][];
  statuses: string[];
  finalMessages: { text: string; title?: string; suggestions?: string[] }[];
  brandProfiles: unknown[];
  themePatches: ThemePatch[];
  activity: GenerationEventInput[];
  currentSections: SectionNode[];
  changedSectionIds: string[];
} {
  const applied: SectionNode[][] = [];
  const statuses: string[] = [];
  const finalMessages: { text: string; title?: string; suggestions?: string[] }[] = [];
  const brandProfiles: unknown[] = [];
  const themePatches: ThemePatch[] = [];
  const activity: GenerationEventInput[] = [];
  const currentSections: SectionNode[] = [];
  const changedSectionIds: string[] = [];

  const deps: RunGenerationDeps = {
    streamChat: fakeStream([]),
    getCurrentSections: () => [...currentSections],
    applySections: (sections) => applied.push(sections),
    applyBrand: (profile) => brandProfiles.push(profile),
    applyTheme: (patch) => themePatches.push(patch),
    onActivity: (event) => activity.push(event),
    onSectionChanged: (sectionId) => changedSectionIds.push(sectionId),
    setStatus: (text) => statuses.push(text),
    setFinalMessage: (text, title, suggestions) => finalMessages.push({ text, title, suggestions }),
    ...overrides,
  };

  return { deps, applied, statuses, finalMessages, brandProfiles, themePatches, activity, currentSections, changedSectionIds };
}

describe("runGeneration", () => {
  it("applies sections as they stream and the final message once", async () => {
    const { deps, applied, finalMessages, activity, changedSectionIds } = makeDeps({
      streamChat: fakeStream([
        { type: "section", node: section("hero") },
        {
          type: "section",
          node: { id: "footer", kind: "footer", variant: "simple", content: { companyName: "Acme" } },
        },
        { type: "message", text: "Built it.", title: "My Site" },
      ]),
    });

    await runGeneration(new AbortController().signal, deps);

    expect(applied).toHaveLength(2);
    expect(applied[applied.length - 1]!.map((s) => s.id)).toEqual(["hero", "footer"]);
    expect(finalMessages).toEqual([{ text: "Built it.", title: "My Site" }]);
    expect(activity).toEqual([
      { type: "section", status: "complete", label: "Added hero section", detail: "centered-poster" },
      { type: "section", status: "complete", label: "Added footer section", detail: "simple" },
    ]);
    expect(changedSectionIds).toEqual(["hero", "footer"]);
  });

  it("threads follow-up suggestions from the final message item through to setFinalMessage", async () => {
    const { deps, finalMessages } = makeDeps({
      streamChat: fakeStream([
        { type: "section", node: section("hero") },
        {
          type: "message",
          text: "Built it.",
          suggestions: ["Add a pricing section", "Try a bolder color palette"],
        },
      ]),
    });

    await runGeneration(new AbortController().signal, deps);

    expect(finalMessages).toEqual([
      { text: "Built it.", title: undefined, suggestions: ["Add a pricing section", "Try a bolder color palette"] },
    ]);
  });

  it("streams reasoning chunks as running, then flips to complete once content starts", async () => {
    const reasoningCalls: { text: string; status: "running" | "complete" }[] = [];
    const { deps, finalMessages } = makeDeps({
      streamChat: () => ({
        async *[Symbol.asyncIterator]() {
          yield { type: "reasoning" as const, text: "Thinking about " };
          yield { type: "reasoning" as const, text: "the layout." };
          yield {
            type: "content" as const,
            text: JSON.stringify({ type: "message", text: "Built it." }),
          };
        },
      }),
      onReasoning: (text, status) => reasoningCalls.push({ text, status }),
    });

    await runGeneration(new AbortController().signal, deps);

    expect(reasoningCalls).toEqual([
      { text: "Thinking about ", status: "running" },
      { text: "Thinking about the layout.", status: "running" },
      { text: "Thinking about the layout.", status: "complete" },
    ]);
    expect(finalMessages).toEqual([{ text: "Built it.", title: undefined }]);
  });

  it("does not call onReasoning when a model returns no reasoning", async () => {
    const reasoningCalls: unknown[] = [];
    const { deps } = makeDeps({
      streamChat: fakeStream([{ type: "message", text: "Built it." }]),
      onReasoning: (text, status) => reasoningCalls.push({ text, status }),
    });

    await runGeneration(new AbortController().signal, deps);

    expect(reasoningCalls).toEqual([{ text: "", status: "complete" }]);
  });

  it("does not mistake the closing delimiter of a JSON array for a chat reply", async () => {
    const { deps, finalMessages } = makeDeps({
      streamChat: () => ({
        async *[Symbol.asyncIterator]() {
          yield {
            type: "content" as const,
            text: JSON.stringify([{ type: "message", text: "Built it." }]),
          };
        },
      }),
    });

    await runGeneration(new AbortController().signal, deps);

    expect(finalMessages).toEqual([{ text: "Built it.", title: undefined }]);
  });

  it("applies a brand item without treating it as page content", async () => {
    const { deps, brandProfiles, finalMessages, changedSectionIds } = makeDeps({
      streamChat: fakeStream([
        { type: "brand", profile: { name: "Fresh Roast" } },
        { type: "section", node: section("hero") },
        { type: "message", text: "Built it." },
      ]),
    });

    await runGeneration(new AbortController().signal, deps);

    expect(brandProfiles).toEqual([{ name: "Fresh Roast" }]);
    expect(finalMessages).toEqual([{ text: "Built it.", title: undefined }]);
    // Only the section counts as a preview change, not the brand update.
    expect(changedSectionIds).toEqual(["hero"]);
  });

  it("applies a theme-only update without requiring the model to repeat sections", async () => {
    const { deps, themePatches, finalMessages, changedSectionIds, currentSections } = makeDeps({
      streamChat: fakeStream([
        {
          type: "theme",
          patch: { color: { actionPrimary: "#B91C1C", actionPrimaryText: "#FFFFFF" } },
        },
        { type: "message", text: "Updated the buttons with a Christmas red." },
      ]),
    });
    currentSections.push(section("hero"), section("footer"));

    await runGeneration(new AbortController().signal, deps);

    expect(themePatches).toEqual([
      { color: { actionPrimary: "#B91C1C", actionPrimaryText: "#FFFFFF" } },
    ]);
    expect(finalMessages).toEqual([
      { text: "Updated the buttons with a Christmas red.", title: undefined },
    ]);
    // A theme patch restyles every currently rendered section, not just one.
    expect(changedSectionIds).toEqual(["hero", "footer"]);
  });

  it("falls back to a generic message when sections streamed but no closing message arrived", async () => {
    const { deps, finalMessages } = makeDeps({
      streamChat: fakeStream([{ type: "section", node: section("hero") }]),
    });

    await runGeneration(new AbortController().signal, deps);

    expect(finalMessages).toEqual([
      { text: "Updated the page (the model didn't send a closing summary).", title: undefined },
    ]);
  });

  it("renders a non-JSON completion as a chat-only reply", async () => {
    const { deps, applied, finalMessages } = makeDeps({
      streamChat: () => ({
        async *[Symbol.asyncIterator]() {
          yield { type: "content" as const, text: "A strong hero headline is specific, outcome-led, and easy to scan." };
        },
      }),
    });

    await runGeneration(new AbortController().signal, deps);

    expect(applied).toEqual([]);
    expect(finalMessages).toEqual([
      {
        text: "A strong hero headline is specific, outcome-led, and easy to scan.",
        title: undefined,
      },
    ]);
  });

  it("does not treat malformed structured output as a chat reply", async () => {
    const { deps } = makeDeps({ streamChat: fakeStream(["{not valid JSON"]) });

    await expect(runGeneration(new AbortController().signal, deps)).rejects.toThrow(
      "Model response didn't contain any page content.",
    );
  });

  it("retries once when an attempt streams nothing at all, then succeeds", async () => {
    const streamChat = vi
      .fn()
      .mockImplementationOnce(fakeStream([]))
      .mockImplementationOnce(fakeStream([{ type: "message", text: "Built it on try 2." }]));
    const { deps, statuses, finalMessages } = makeDeps({ streamChat });

    await runGeneration(new AbortController().signal, deps);

    expect(streamChat).toHaveBeenCalledTimes(2);
    expect(statuses).toEqual(["That didn't come through cleanly — trying again…"]);
    expect(finalMessages).toEqual([{ text: "Built it on try 2.", title: undefined }]);
  });

  it("throws after exhausting all attempts with nothing parsed", async () => {
    const { deps } = makeDeps({ streamChat: fakeStream([]) });

    await expect(runGeneration(new AbortController().signal, deps)).rejects.toThrow(
      "Model response didn't contain any page content.",
    );
  });

  // Regression test for the bug a review pass caught: a mid-stream error
  // used to bypass the retry loop entirely AND the incremental section
  // writes replaced the whole page, so a partial failure could delete
  // sections from *before* this turn started, not just fail to add new
  // ones.
  it("does not lose pre-existing sections when an attempt errors partway through, and retries", async () => {
    const streamChat = vi
      .fn()
      .mockImplementationOnce(fakeStream([{ type: "section", node: section("hero") }], true))
      .mockImplementationOnce(
        fakeStream([
          { type: "section", node: section("hero") },
          { type: "message", text: "Recovered." },
        ]),
      );
    const { deps, applied, statuses, currentSections } = makeDeps({ streamChat });
    currentSections.push(section("existing-footer"));

    await runGeneration(new AbortController().signal, deps);

    // The failing attempt's one successful section-apply must include the
    // pre-existing section, not just the newly streamed one.
    const firstApply = applied[0]!.map((s) => s.id);
    expect(firstApply).toContain("existing-footer");
    expect(firstApply).toContain("hero");
    expect(streamChat).toHaveBeenCalledTimes(2);
    expect(statuses).toEqual(["That didn't come through cleanly — trying again…"]);
  });

  it("re-throws the original error after the final attempt still fails mid-stream", async () => {
    const { deps } = makeDeps({
      streamChat: fakeStream([{ type: "section", node: section("hero") }], true),
    });

    await expect(runGeneration(new AbortController().signal, deps)).rejects.toThrow(
      "stream broke",
    );
  });

  it("propagates AbortError immediately without retrying", async () => {
    const streamChat = vi.fn().mockImplementation((_signal: AbortSignal) => ({
      async *[Symbol.asyncIterator]() {
        throw new DOMException("aborted", "AbortError");
      },
    }));
    const { deps, statuses } = makeDeps({ streamChat });

    await expect(runGeneration(new AbortController().signal, deps)).rejects.toMatchObject({
      name: "AbortError",
    });
    expect(streamChat).toHaveBeenCalledTimes(1);
    expect(statuses).toEqual([]);
  });

  it("replaces an existing section by id instead of duplicating it", async () => {
    const { deps, applied, currentSections, changedSectionIds } = makeDeps({
      streamChat: fakeStream([
        { type: "section", node: { ...section("hero"), content: { headline: "v2" } } },
      ]),
    });
    currentSections.push(section("hero"));

    await runGeneration(new AbortController().signal, deps);

    const last = applied[applied.length - 1]!;
    expect(last).toHaveLength(1);
    expect(last[0]!.content.headline).toBe("v2");
    expect(changedSectionIds).toEqual(["hero"]);
  });

  it("inserts a newly added section before an existing footer instead of after it", async () => {
    const { deps, applied, currentSections } = makeDeps({
      streamChat: fakeStream([
        { type: "section", node: section("hero") },
        {
          type: "section",
          node: { id: "footer", kind: "footer", variant: "simple", content: { companyName: "Acme" } },
        },
        {
          type: "section",
          node: {
            id: "testimonials",
            kind: "testimonials",
            variant: "spotlight",
            content: { items: [{ quote: "Great work.", author: "A. Customer" }] },
          },
        },
      ]),
    });
    currentSections.push(
      section("hero"),
      { id: "footer", kind: "footer", variant: "simple", content: { companyName: "Acme" } },
    );

    await runGeneration(new AbortController().signal, deps);

    const last = applied[applied.length - 1]!;
    expect(last.map((s) => s.id)).toEqual(["hero", "testimonials", "footer"]);
  });

  it("enforces a scoped edit even when the model returns other sections", async () => {
    const { deps, applied, currentSections } = makeDeps({
      allowedSectionId: "hero",
      streamChat: fakeStream([
        { type: "section", node: { ...section("footer"), content: { headline: "changed" } } },
        { type: "section", node: { ...section("hero"), content: { headline: "hero v2" } } },
        { type: "message", text: "Updated the hero." },
      ]),
    });
    currentSections.push(section("hero"), section("footer"));

    await runGeneration(new AbortController().signal, deps);

    const last = applied[applied.length - 1]!;
    expect(last.find((item) => item.id === "hero")?.content.headline).toBe("hero v2");
    expect(last.find((item) => item.id === "footer")?.content.headline).toBe("footer");
  });
});
