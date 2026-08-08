import type { BrandProfile, SectionNode } from "@fe-site-builder/schema";
import { extractNextStreamItem, type ThemePatch } from "@/llm/parseSectionStream";
import type { GenerationEventInput } from "@/chat/generationEvents";
import type { StreamChatChunk } from "@/llm/client";

export interface RunGenerationDeps {
  streamChat: (signal: AbortSignal) => AsyncIterable<StreamChatChunk>;
  /** Called fresh at the start of every attempt — always the live current page, not a snapshot from before this turn. */
  getCurrentSections: () => SectionNode[];
  applySections: (sections: SectionNode[]) => void;
  applyBrand: (profile: Partial<BrandProfile>) => void;
  applyTheme: (patch: ThemePatch) => void;
  /** Records validated work for the chat thread without affecting page state. */
  onActivity?: (event: GenerationEventInput) => void;
  /**
   * Fired once a section id has actually landed in applied page state — so
   * a caller can flash/outline it in the live preview. Also fired for every
   * current section on a theme-only patch, since that visually touches
   * every rendered section at once.
   */
  onSectionChanged?: (sectionId: string) => void;
  setStatus: (text: string) => void;
  setFinalMessage: (text: string, title?: string, suggestions?: string[]) => void;
  /**
   * Cumulative reasoning text for the current attempt, and whether it's
   * still streaming. Best-effort: a model that doesn't return reasoning
   * simply never triggers this. Reset per attempt, same as `sections`.
   */
  onReasoning?: (text: string, status: "running" | "complete") => void;
  /** When set, only this existing section may be changed by the stream. */
  allowedSectionId?: string;
  maxAttempts?: number;
}

const DEFAULT_MAX_ATTEMPTS = 2;
const RETRY_STATUS = "That didn't come through cleanly — trying again…";
const NO_SUMMARY_MESSAGE = "Updated the page (the model didn't send a closing summary).";

/**
 * A provider may legitimately return prose for a conversation-only turn.
 * Do not mistake malformed JSON for prose: a brace/bracket means the model
 * attempted the structured protocol and should still surface a real error.
 */
function plainTextReply(buffer: string): string | undefined {
  const text = buffer.trim();
  return text && !/[{}\[\]]/.test(text) ? text : undefined;
}

/**
 * Drains a generation stream, applying each section/brand item as it
 * arrives (so the preview builds up live), and retries on failure —
 * bounded by `maxAttempts`.
 *
 * Every attempt seeds its working `sections` from `getCurrentSections()`
 * (the live page, re-read fresh each attempt) rather than starting empty.
 * This is the key correctness property: a section is only ever pushed or
 * replaced by id as it streams in, never wholesale-reset to an empty/
 * partial array. So if an attempt fails partway through — a malformed
 * item, a network error, anything — whatever it already streamed stays
 * applied, and anything it never got to simply keeps its prior content.
 * A failed attempt can update sections; it can never delete ones it
 * didn't reach.
 *
 * Both failure modes retry: a stream that ends cleanly with nothing
 * parsed (model narrated prose instead of JSON), and a stream that
 * throws partway through (malformed item, network/provider error).
 * AbortError always propagates immediately without retrying.
 */
export async function runGeneration(
  signal: AbortSignal,
  deps: RunGenerationDeps,
): Promise<void> {
  const maxAttempts = deps.maxAttempts ?? DEFAULT_MAX_ATTEMPTS;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const sections: SectionNode[] = [...deps.getCurrentSections()];
    let sawMessage = false;
    let sawPageUpdateThisAttempt = false;

    try {
      let buffer = "";
      let reasoningBuffer = "";
      let sawContentThisAttempt = false;
      for await (const chunk of deps.streamChat(signal)) {
        if (chunk.type === "reasoning") {
          reasoningBuffer += chunk.text;
          deps.onReasoning?.(reasoningBuffer, "running");
          continue;
        }
        if (!sawContentThisAttempt) {
          sawContentThisAttempt = true;
          deps.onReasoning?.(reasoningBuffer, "complete");
        }
        buffer += chunk.text;

        let extracted;
        while ((extracted = extractNextStreamItem(buffer))) {
          buffer = buffer.slice(extracted.consumed);
          const item = extracted.item;

          if (item.type === "section") {
            // A scoped edit is enforced here, at the point where stream output
            // becomes page state. Prompt instructions alone are not enough.
            if (deps.allowedSectionId && item.node.id !== deps.allowedSectionId) continue;
            sawPageUpdateThisAttempt = true;
            const existingIndex = sections.findIndex((s) => s.id === item.node.id);
            if (existingIndex === -1) {
              // A brand-new section always lands at the end of the local
              // array by default (it's simply pushed as the stream reaches
              // it), regardless of where the model intended it in the page.
              // An existing footer must stay last, so insert ahead of it
              // rather than after — otherwise every newly added section
              // (testimonials, FAQ, whatever) would push the footer out of
              // its structural position at the bottom of the page.
              const footerIndex = sections.findIndex((s) => s.kind === "footer");
              if (footerIndex === -1) sections.push(item.node);
              else sections.splice(footerIndex, 0, item.node);
            } else {
              sections[existingIndex] = item.node;
            }
            deps.applySections([...sections]);
            deps.onSectionChanged?.(item.node.id);
            deps.onActivity?.({
              type: "section",
              status: "complete",
              label: `${existingIndex === -1 ? "Added" : "Updated"} ${item.node.kind} section`,
              detail: item.node.variant,
            });
          } else if (item.type === "theme") {
            // A scoped edit must remain scoped to its selected section.
            if (deps.allowedSectionId) continue;
            sawPageUpdateThisAttempt = true;
            deps.applyTheme(item.patch);
            // A theme patch restyles every rendered section at once, not
            // just one — flash them all rather than none.
            for (const existing of sections) deps.onSectionChanged?.(existing.id);
            deps.onActivity?.({
              type: "theme",
              status: "complete",
              label: item.patch.themeId ? "Applied site theme" : "Updated global theme tokens",
              detail: item.patch.themeId ?? "Semantic color, type, and spacing tokens",
            });
          } else if (item.type === "brand") {
            deps.applyBrand(item.profile);
            deps.onActivity?.({
              type: "brand",
              status: "complete",
              label: "Updated brand profile",
              detail: Object.keys(item.profile).join(", ") || "Brand details",
            });
          } else {
            sawMessage = true;
            deps.setFinalMessage(item.text, item.title, item.suggestions);
          }
        }
      }

      const plainReply = plainTextReply(buffer);
      if (plainReply) {
        deps.setFinalMessage(plainReply);
        return;
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") throw error;
      if (attempt === maxAttempts) throw error;
      deps.setStatus(RETRY_STATUS);
      deps.onActivity?.({ type: "status", status: "running", label: RETRY_STATUS });
      continue;
    }

    if (sawMessage || sawPageUpdateThisAttempt) {
      if (!sawMessage) deps.setFinalMessage(NO_SUMMARY_MESSAGE);
      return;
    }

    if (attempt === maxAttempts) {
      throw new Error("Model response didn't contain any page content.");
    }
    deps.setStatus(RETRY_STATUS);
    deps.onActivity?.({ type: "status", status: "running", label: RETRY_STATUS });
  }
}
