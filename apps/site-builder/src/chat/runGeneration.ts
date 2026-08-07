import type { BrandProfile, SectionNode } from "@fe-site-builder/schema";
import { extractNextStreamItem } from "@/llm/parseSectionStream";

export interface RunGenerationDeps {
  streamChat: (signal: AbortSignal) => AsyncIterable<string>;
  /** Called fresh at the start of every attempt — always the live current page, not a snapshot from before this turn. */
  getCurrentSections: () => SectionNode[];
  applySections: (sections: SectionNode[]) => void;
  applyBrand: (profile: Partial<BrandProfile>) => void;
  setStatus: (text: string) => void;
  setFinalMessage: (text: string, title?: string) => void;
  /** When set, only this existing section may be changed by the stream. */
  allowedSectionId?: string;
  maxAttempts?: number;
}

const DEFAULT_MAX_ATTEMPTS = 2;
const RETRY_STATUS = "That didn't come through cleanly — trying again…";
const NO_SUMMARY_MESSAGE = "Updated the page (the model didn't send a closing summary).";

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
    let sawSectionThisAttempt = false;

    try {
      let buffer = "";
      for await (const chunk of deps.streamChat(signal)) {
        buffer += chunk;

        let extracted;
        while ((extracted = extractNextStreamItem(buffer))) {
          buffer = buffer.slice(extracted.consumed);
          const item = extracted.item;

          if (item.type === "section") {
            // A scoped edit is enforced here, at the point where stream output
            // becomes page state. Prompt instructions alone are not enough.
            if (deps.allowedSectionId && item.node.id !== deps.allowedSectionId) continue;
            sawSectionThisAttempt = true;
            const existingIndex = sections.findIndex((s) => s.id === item.node.id);
            if (existingIndex === -1) sections.push(item.node);
            else sections[existingIndex] = item.node;
            deps.applySections([...sections]);
          } else if (item.type === "brand") {
            deps.applyBrand(item.profile);
          } else {
            sawMessage = true;
            deps.setFinalMessage(item.text, item.title);
          }
        }
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") throw error;
      if (attempt === maxAttempts) throw error;
      deps.setStatus(RETRY_STATUS);
      continue;
    }

    if (sawMessage || sawSectionThisAttempt) {
      if (!sawMessage) deps.setFinalMessage(NO_SUMMARY_MESSAGE);
      return;
    }

    if (attempt === maxAttempts) {
      throw new Error("Model response didn't contain any page content.");
    }
    deps.setStatus(RETRY_STATUS);
  }
}
