import { createSdkMcpServer, tool } from "@anthropic-ai/claude-agent-sdk";
import { z } from "zod";

export type PageContentCheck = { ok: true } | { ok: false; reason: string };

/**
 * The content rules a generated page's HTML must follow. Shared by
 * `validateStaticProject` (the final gate before a revision is promoted)
 * and the `check_page_html` MCP tool exposed to the generating agent (see
 * `validatorMcpServer`) — one rule set, checked in two places, so the agent
 * can self-correct before finishing instead of only finding out after the
 * fact when the whole turn gets rejected.
 */
export function checkPageContent(html: string): PageContentCheck {
  if (/<script\b|\bon\w+\s*=|<iframe\b|<object\b|<embed\b|<base\b/i.test(html)) {
    return {
      ok: false,
      reason: "Contains executable, embedded, or base content (a <script> tag, an inline event-handler attribute like onclick, or an <iframe>/<object>/<embed>/<base> element). This project has no execution sandbox for generated pages, so none of these are ever permitted.",
    };
  }
  return { ok: true };
}

const checkPageHtmlInput = z.object({
  html: z.string().min(1).max(200_000),
});

/**
 * Lets the generating agent self-check a page against the same rules
 * `validateStaticProject` enforces as the final gate (see `checkPageContent`),
 * before it ever finishes its turn — catching a stray <script> tag or a
 * executable content itself is much cheaper than failing the whole turn
 * after the fact and needing an outer retry (see ClaudeAgentRunner.run and
 * apps/api's generate handler for that fallback). Builder IDs are injected
 * only after this content check succeeds.
 */
export function validatorMcpServer() {
  return createSdkMcpServer({
    name: "validator",
    instructions: "Call check_page_html with a page's full HTML before finishing your turn, for every page file you write or edit. Fix anything it reports — do not guess whether a page passes.",
    alwaysLoad: true,
    tools: [tool(
      "check_page_html",
      "Checks a page's HTML against the static-project content rules (no script/iframe/object/embed/base elements or inline event handlers). Call this before finishing any page you write or edit.",
      checkPageHtmlInput.shape,
      async (input) => {
        const result = checkPageContent(input.html);
        return { content: [{ type: "text", text: result.ok ? "OK: this page passes validation." : `FAIL: ${result.reason}` }] };
      },
      { alwaysLoad: true },
    )],
  });
}
