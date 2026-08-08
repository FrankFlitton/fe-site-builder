import { resolve } from "node:path";

export const ALLOWED_FILES = /^(manifest\.json|pages\/[A-Za-z0-9][A-Za-z0-9._-]*\.html|styles\/[A-Za-z0-9][A-Za-z0-9._-]*\.css|assets\/[A-Za-z0-9][A-Za-z0-9._-]*\.(?:avif|gif|jpe?g|png|svg|webp|woff2))$/i;

export const AGENT_TOOLS = ["Read", "Write", "Edit", "Glob", "Grep"];
export const BLOCKED_AGENT_TOOLS = ["Bash", "WebFetch", "WebSearch", "Task", "Agent"];
// A site build commonly needs planning, a manifest, one or more pages,
// styling, and validation/fixes. Leave enough room to complete that full
// cycle without truncating a valid multi-file project midway through.
export const MAX_AGENT_TURNS = 30;
// Vendored from Anthropic's official marketplace. The SDK supports explicit
// local plugin paths, not marketplace installation during an agent run.
export const FRONTEND_DESIGN_PLUGIN = resolve(import.meta.dirname, "../plugins/frontend-design");
// Our own skill, not vendored — documents the exact rules checkPageContent
// enforces and tells the agent to self-check via the validator MCP tool
// before finishing, instead of finding out only when the whole turn fails.
export const SITE_VALIDATOR_PLUGIN = resolve(import.meta.dirname, "../plugins/site-validator");
