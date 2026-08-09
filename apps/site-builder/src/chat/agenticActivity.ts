import { unstable_defaultDirectiveFormatter } from "@assistant-ui/react";
import { isAgenticManifest, type AgenticArtifact, type AgenticRevision } from "@fe-site-builder/schema";

/** Strips `:type[label]{name=id}` directives (see components/assistant-ui/node-directive.tsx) — e.g. deriving a chat title from the prompt. */
function stripDirectives(input: string): string {
  return unstable_defaultDirectiveFormatter.parse(input)
    .filter((segment) => segment.kind === "text")
    .map((segment) => segment.text)
    .join("");
}

export function agenticActivityLabel(text: string): string {
  const firstLine = text.split("\n").find((line) => line.trim().length > 0)?.trim() ?? text;
  return firstLine.length > 100 ? `${firstLine.slice(0, 97)}…` : firstLine;
}

export function agenticActivityDetail(input: unknown): string | undefined {
  if (input === undefined) return undefined;
  try {
    const detail = JSON.stringify(input, null, 2);
    return detail.length > 2_000 ? `${detail.slice(0, 1_997)}…` : detail;
  } catch {
    return undefined;
  }
}

export function agenticTitleFromPrompt(input: string): string {
  const text = stripDirectives(input).replace(/\s+/g, " ").trim();
  // Scoped to the first sentence only — a multi-sentence prompt (e.g. the
  // onboarding boilerplate's "...website. Use the approved shared business
  // profile for the copy...") has its own unrelated "for" clause later on,
  // and a whole-string match picks that up instead of the intended subject.
  const firstSentence = text.split(/[.!?]/, 1)[0] ?? text;
  const subject = /\bfor\s+(.+)/i.exec(firstSentence)?.[1] ?? firstSentence;
  const title = subject.replace(/^(?:a|an|the)\s+/i, "").trim();
  return title.length > 56 ? `${title.slice(0, 53).trimEnd()}…` : title || "Untitled site";
}

/** Best-effort: a malformed value here shouldn't sink an otherwise-valid revision, only drop the flash cue. */
function looseChangedElementIds(value: unknown): Record<string, string[]> | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const entries = Object.entries(value as Record<string, unknown>);
  const valid = entries.every(([, ids]) => Array.isArray(ids) && ids.every((id) => typeof id === "string"));
  return valid ? (value as Record<string, string[]>) : undefined;
}

export function agenticRevisionFromEvent(value: unknown): AgenticRevision | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const revision = value as Record<string, unknown>;
  if (typeof revision.chatId !== "string" || !Number.isSafeInteger(revision.revision) || (revision.revision as number) < 1
    || !isAgenticManifest(revision.manifest) || typeof revision.hash !== "string" || typeof revision.createdAt !== "string"
    || (revision.source !== "agent" && revision.source !== "editor" && revision.source !== "seed")) return undefined;
  return { ...(revision as AgenticRevision), changedElementIds: looseChangedElementIds(revision.changedElementIds) };
}

export function withPromotedRevision(existing: AgenticArtifact | undefined, revision: AgenticRevision): AgenticArtifact {
  return {
    activeRevision: revision.revision,
    revisions: [...(existing?.revisions ?? []).filter((item) => item.revision !== revision.revision), revision]
      .sort((left, right) => left.revision - right.revision),
  };
}
