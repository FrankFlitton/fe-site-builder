import { cp, mkdir, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import { createHash, randomUUID } from "node:crypto";
import { join, relative, resolve, sep } from "node:path";
import { load } from "cheerio";
import type { Element, ParentNode } from "domhandler";
import { createSdkMcpServer, query, tool, type Options } from "@anthropic-ai/claude-agent-sdk";
import { z } from "zod";
import { isAgenticManifest, toBrandCapsule, type AgenticManifest, type AgenticRevision, type BrandProfile, type EditorCommand } from "@fe-site-builder/schema";
import type { SiteBuilderStorage } from "@fe-site-builder/storage";

const ALLOWED_FILES = /^(manifest\.json|pages\/[A-Za-z0-9][A-Za-z0-9._-]*\.html|styles\/[A-Za-z0-9][A-Za-z0-9._-]*\.css|assets\/[A-Za-z0-9][A-Za-z0-9._-]*\.(?:avif|gif|jpe?g|png|svg|webp|woff2))$/i;

export class ProjectValidationError extends Error {}

export type AgentRunRequest = { prompt: string; projectDir: string; chatId: string; revision: number; businessContext?: BrandProfile; signal?: AbortSignal };
export type AgentRunEvent =
  | { type: "status"; text: string }
  // Ordinary model narration only. Extended thinking is never forwarded.
  | { type: "reasoning"; text: string }
  | { type: "tool"; name: string; input?: unknown };
export interface AgentRunner { run(request: AgentRunRequest): AsyncIterable<AgentRunEvent>; }

/** Explicit capability boundary for a future Claude Agent SDK adapter. */
export const agentSkillCatalog = [
  { name: "project", purpose: "Read, list, search, write, and edit only files inside the staging project." },
  { name: "design", purpose: "Use ordinary static HTML, local CSS, and semantic tokens." },
  { name: "validation", purpose: "Finish with manifest.json and at least one valid page." },
] as const;

const AGENT_TOOLS = ["Read", "Write", "Edit", "Glob", "Grep"];
const BLOCKED_AGENT_TOOLS = ["Bash", "WebFetch", "WebSearch", "Task", "Agent"];
// A site build commonly needs planning, a manifest, one or more pages,
// styling, and validation/fixes. Leave enough room to complete that full
// cycle without truncating a valid multi-file project midway through.
const MAX_AGENT_TURNS = 30;
// Vendored from Anthropic's official marketplace. The SDK supports explicit
// local plugin paths, not marketplace installation during an agent run.
const FRONTEND_DESIGN_PLUGIN = resolve(import.meta.dirname, "../plugins/frontend-design");
// Our own skill, not vendored — documents the exact rules checkPageContent
// enforces and tells the agent to self-check via the validator MCP tool
// before finishing, instead of finding out only when the whole turn fails.
const SITE_VALIDATOR_PLUGIN = resolve(import.meta.dirname, "../plugins/site-validator");
const AGENT_SYSTEM_PROMPT = `You are building a static, multi-page website in the current working directory. You may only read, list, search, write, and edit files in this project. Do not use shell, network, browser, package-install, or task/sub-agent tools. Create or update manifest.json, pages/*.html, styles/*.css, and local assets only.

manifest.json is mandatory and must be JSON matching this exact shape (with your own name/pages):
{"version":1,"name":"Ember","entryPageId":"home","pages":[{"id":"home","path":"/","title":"Home","file":"pages/home.html"}]}
Every page entry must have string id, path, title, and a file exactly matching pages/<filename>.html. entryPageId must equal one page id. Do not add manifest fields other than version, name, entryPageId, pages, and optional theme. Create every listed HTML file.

Never write scripts, inline event handlers, iframes, object, embed elements, or base elements. Use ordinary local CSS with semantic CSS custom properties and responsive layouts. Do not add or intentionally remove builder/editor metadata attributes; the server assigns and preserves those after validation. Pages are served at the root of a revision-specific origin, so refer to local assets with root-relative URLs such as /styles/site.css and /assets/logo.svg. Link internal pages by their manifest path (for example, /contact). When the Pexels search tool is available, use it for a relevant photographic image rather than inventing an image URL; use only the URL returned by that tool and include visible photographer attribution near the image. The API appends a canonical business context retrieved from its database to every request: use it as authoritative for business facts, voice, calls to action, and visual direction. Do not invent facts that conflict with it. Before finishing, read manifest.json and verify the required shape and referenced pages.`;

const pexelsInput = z.object({
  query: z.string().trim().min(3).max(160),
  orientation: z.enum(["landscape", "portrait", "square"]).optional(),
  limit: z.number().int().min(1).max(8).optional(),
});

type PexelsPhoto = {
  id: number;
  width: number;
  height: number;
  url: string;
  photographer: string;
  photographer_url: string;
  alt: string;
  src: { large2x: string; landscape: string; portrait: string };
};

async function searchPexels(input: z.infer<typeof pexelsInput>, accessKey: string) {
  const url = new URL("https://api.pexels.com/v1/search");
  url.searchParams.set("query", input.query);
  url.searchParams.set("per_page", String(input.limit ?? 6));
  if (input.orientation) url.searchParams.set("orientation", input.orientation);
  const response = await fetch(url, { headers: { Authorization: accessKey } });
  if (!response.ok) throw new Error(`Pexels search failed (${response.status}).`);
  const payload = await response.json() as { photos?: PexelsPhoto[] };
  return (payload.photos ?? []).map((photo) => ({
    id: `pexels:${photo.id}`,
    imageUrl: input.orientation === "portrait" ? photo.src.portrait : input.orientation === "landscape" ? photo.src.landscape : photo.src.large2x,
    alt: photo.alt || "Pexels photo",
    width: photo.width,
    height: photo.height,
    credit: { provider: "Pexels", photographerName: photo.photographer, photographerUrl: photo.photographer_url, providerUrl: photo.url },
  }));
}

function pexelsMcpServer(accessKey: string) {
  return createSdkMcpServer({
    name: "pexels",
    instructions: "Search Pexels for a concrete scene when the page benefits from a photograph. The returned URL is the only permitted remote image URL. Preserve the credit metadata in visible page attribution.",
    alwaysLoad: true,
    tools: [tool("search_stock_photos", "Search Pexels for concrete, credited stock photography. Use before placing a stock photo in a generated page.", pexelsInput.shape, async (input) => ({
      content: [{ type: "text", text: JSON.stringify(await searchPexels(input, accessKey)) }],
    }), { alwaysLoad: true })],
  });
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
function validatorMcpServer() {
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

/** Server-only Agent SDK adapter, constrained to the staged project. */
export class ClaudeAgentRunner implements AgentRunner {
  // Each turn stages into a fresh directory (see AgenticProjectService.createStaging),
  // so the only continuity a chat has across turns is this session id — without
  // it every prompt starts a cold Claude session with no memory of prior turns.
  private readonly sessionIds = new Map<string, string>();

  constructor(private readonly apiKey: string, private readonly model?: string, private readonly pexelsApiKey?: string) {}

  async *run(request: AgentRunRequest): AsyncIterable<AgentRunEvent> {
    const abortController = new AbortController();
    const abort = () => abortController.abort();
    request.signal?.addEventListener("abort", abort, { once: true });
    try {
      const resume = this.sessionIds.get(request.chatId);
      const pexels = this.pexelsApiKey ? pexelsMcpServer(this.pexelsApiKey) : undefined;
      const validator = validatorMcpServer();
      const options: Options = {
        abortController,
        cwd: request.projectDir,
        model: this.model,
        tools: AGENT_TOOLS,
        allowedTools: [
          ...AGENT_TOOLS,
          "mcp__validator__check_page_html",
          ...(pexels ? ["mcp__pexels__search_stock_photos"] : []),
        ],
        disallowedTools: BLOCKED_AGENT_TOOLS,
        permissionMode: "acceptEdits",
        maxTurns: MAX_AGENT_TURNS,
        settingSources: [],
        strictMcpConfig: true,
        plugins: [
          { type: "local", path: FRONTEND_DESIGN_PLUGIN, skipMcpDiscovery: true },
          { type: "local", path: SITE_VALIDATOR_PLUGIN, skipMcpDiscovery: true },
        ],
        skills: ["frontend-design:frontend-design", "site-validator:site-validator"],
        mcpServers: { validator, ...(pexels ? { pexels } : {}) },
        systemPrompt: { type: "preset", preset: "claude_code", append: AGENT_SYSTEM_PROMPT },
        env: { ...process.env, ANTHROPIC_API_KEY: this.apiKey, CLAUDE_AGENT_SDK_CLIENT_APP: "fe-site-builder" },
        ...(resume ? { resume } : {}),
      };
      const businessContext = JSON.stringify(toBrandCapsule(request.businessContext ?? {}));
      const prompt = `${request.prompt}\n\nCanonical business context (retrieved by the API from SQLite):\n${businessContext}`;
      for await (const event of query({ prompt, options })) {
        if (event.type === "assistant") {
          this.sessionIds.set(request.chatId, event.session_id);
          const text = event.message.content.filter((block) => block.type === "text").map((block) => block.text).join("\n").trim();
          if (text) yield { type: "reasoning", text };
          for (const block of event.message.content) {
            if (block.type === "tool_use") {
              yield { type: "tool", name: block.name, input: block.input };
            }
          }
        } else if (event.type === "result") {
          this.sessionIds.set(request.chatId, event.session_id);
          if (event.subtype !== "success") throw new Error(event.errors.join("\n") || "Claude generation failed.");
          yield { type: "status", text: "Validating generated project" };
        } else if (event.type === "system" && event.subtype === "init") {
          this.sessionIds.set(request.chatId, event.session_id);
          yield { type: "status", text: "Claude is planning the site" };
        }
      }
    } finally {
      request.signal?.removeEventListener("abort", abort);
    }
  }
}

function projectPath(root: string, chatId: string, revision: number): string {
  return join(root, chatId, "revisions", String(revision));
}

async function walk(root: string, directory = root): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  const result: string[] = [];
  for (const entry of entries) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) result.push(...await walk(root, path));
    else result.push(relative(root, path).split(sep).join("/"));
  }
  return result;
}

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

const EDITABLE_ELEMENT_SELECTOR = "main,section,article,aside,header,footer,nav,div,figure,form,ul,ol,li,h1,h2,h3,h4,h5,h6,p,blockquote,pre,button,a,label,input,textarea,select,img,picture,video,audio";
const BUILDER_ID_PATTERN = /^[A-Za-z0-9_-]+$/;

function builderIdHash(value: string): string {
  let hash = 2_166_136_261;
  for (let index = 0; index < value.length; index++) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16_777_619);
  }
  return (hash >>> 0).toString(36);
}

function builderElementPath($: ReturnType<typeof load>, element: Element): string {
  const segments: string[] = [];
  let current: Element | undefined = element;
  while (current) {
    const tagName = current.tagName;
    const siblings = $(current).parent().children(tagName).toArray() as Element[];
    segments.unshift(`${tagName}:${siblings.indexOf(current)}`);
    const parent: ParentNode | null = current.parent;
    current = parent && "tagName" in parent ? parent as Element : undefined;
  }
  return segments.join("/");
}

/** Builder-owned decoration added after agent validation, never required from the agent. */
export function injectBuilderIds(html: string, pageId = "page"): string {
  const $ = load(html, { xmlMode: false });
  const used = new Set<string>();
  $("[data-builder-id]").each((_index, element) => {
    const id = $(element).attr("data-builder-id");
    if (!id || !BUILDER_ID_PATTERN.test(id) || used.has(id)) $(element).removeAttr("data-builder-id");
    else used.add(id);
  });
  $(EDITABLE_ELEMENT_SELECTOR).each((_index, element) => {
    const node = $(element);
    if (node.attr("data-builder-id")) return;
    const baseId = `builder-${builderIdHash(`${pageId}:${builderElementPath($, element)}`)}`;
    let id = baseId;
    let collision = 1;
    while (used.has(id)) id = `${baseId}-${collision++}`;
    used.add(id);
    node.attr("data-builder-id", id);
  });
  return $.html();
}

export async function validateStaticProject(directory: string): Promise<AgenticManifest> {
  const files = await walk(directory);
  if (!files.includes("manifest.json")) throw new ProjectValidationError("Project must contain manifest.json.");
  for (const file of files) if (!ALLOWED_FILES.test(file)) throw new ProjectValidationError(`Unsafe or unsupported project file: ${file}`);
  const parsed: unknown = JSON.parse(await readFile(join(directory, "manifest.json"), "utf8"));
  if (!isAgenticManifest(parsed)) throw new ProjectValidationError("manifest.json does not meet the agentic project contract.");
  for (const page of parsed.pages) {
    if (!files.includes(page.file)) throw new ProjectValidationError(`Manifest references missing page ${page.file}.`);
    const html = await readFile(join(directory, page.file), "utf8");
    const result = checkPageContent(html);
    if (!result.ok) throw new ProjectValidationError(`${page.file}: ${result.reason}`);
  }
  return parsed;
}

async function injectProjectBuilderIds(directory: string, manifest: AgenticManifest): Promise<void> {
  for (const page of manifest.pages) {
    const filename = join(directory, page.file);
    const source = await readFile(filename, "utf8");
    const decorated = injectBuilderIds(source, page.id);
    if (decorated !== source) await writeFile(filename, decorated);
  }
}

async function digestDirectory(directory: string): Promise<string> {
  const hash = createHash("sha256");
  for (const file of (await walk(directory)).sort()) {
    hash.update(file); hash.update(await readFile(join(directory, file)));
  }
  return hash.digest("hex");
}

function nodeByBuilderId($: ReturnType<typeof load>, id: string) {
  return $("[data-builder-id]").filter((_index, element) => $(element).attr("data-builder-id") === id).first();
}

function applyMoveCommand(html: string, command: Extract<EditorCommand, { type: "move" }>): string {
  if (!command.ids.length || new Set(command.ids).size !== command.ids.length) throw new Error("Select one or more unique elements to move.");
  if (command.ids.includes(command.targetId)) throw new Error("An element cannot be moved relative to itself.");
  const $ = load(html, { xmlMode: false });
  const target = nodeByBuilderId($, command.targetId);
  if (!target.length) throw new Error("Move target no longer exists.");
  const nodes = command.ids.map((id) => {
    const node = nodeByBuilderId($, id);
    if (!node.length) throw new Error(`Selected element ${id} no longer exists.`);
    if (node.find(target).length) throw new Error("An element cannot be moved into its own descendant.");
    return node;
  });
  const acceptsFlowChildren = target.attr("data-builder-dropzone") !== undefined || target.children("[data-builder-id]").length > 0;
  if (command.position === "inside" && !acceptsFlowChildren) throw new Error("Only flow containers accept nested content.");
  if (command.position === "after") {
    // jQuery's target.after(node) always inserts immediately after target;
    // advance an anchor so a multi-selection preserves its visual order.
    let anchor = target;
    for (const node of nodes) { anchor.after(node); anchor = node; }
  } else {
    for (const node of nodes) {
      if (command.position === "before") target.before(node);
      else target.append(node);
    }
  }
  return $.html();
}

function applyStyleChanges(html: string, ids: string[], changes: Array<[string, string]>): string {
  if (!ids.length) throw new Error("Select at least one element to style.");
  const $ = load(html, { xmlMode: false });
  for (const id of ids) {
    const node = nodeByBuilderId($, id);
    if (!node.length) throw new Error(`Selected element ${id} no longer exists.`);
    const existing = node.attr("style")?.trim().replace(/;?$/, ";");
    node.attr("style", `${existing ? `${existing} ` : ""}${changes.map(([property, value]) => `${property}: ${value};`).join(" ")}`);
  }
  return $.html();
}

function sanitizedInlineHtml(value: string): string {
  if (value.length > 20_000) throw new Error("Text edit is too large.");
  const $ = load(`<div id="editor-root">${value}</div>`, { xmlMode: false });
  const allowed = new Set(["B", "BR", "EM", "I", "STRONG"]);
  $("#editor-root *").each((_index, element) => {
    const node = $(element);
    if (!allowed.has(element.tagName.toUpperCase())) node.replaceWith(node.contents());
    else node.removeAttr("style").removeAttr("class").removeAttr("id").removeAttr("href").removeAttr("src");
  });
  return $("#editor-root").html() ?? "";
}

function applyHtmlChange(html: string, id: string, value: string): string {
  const $ = load(html, { xmlMode: false });
  const node = nodeByBuilderId($, id);
  if (!node.length) throw new Error("Selected element no longer exists.");
  if (node.is("img, picture, source")) throw new Error("Use the image editor for images.");
  node.html(sanitizedInlineHtml(value));
  return $.html();
}

function applyImageChange(html: string, id: string, src: string, alt?: string): string {
  const safeSource = /^\/assets\/[A-Za-z0-9][A-Za-z0-9._/-]*$/i.test(src)
    || (/^data:image\/(?:png|jpeg|gif|webp);base64,[A-Za-z0-9+/=\s]+$/i.test(src) && src.length <= 6_000_000);
  if (!safeSource) throw new Error("Images must be a local asset or a supported uploaded image.");
  const $ = load(html, { xmlMode: false });
  const node = nodeByBuilderId($, id);
  if (!node.length) throw new Error("Selected element no longer exists.");
  if (!node.is("img")) throw new Error("Select an image to replace it.");
  node.attr("src", src);
  if (alt !== undefined) node.attr("alt", alt.slice(0, 500));
  return $.html();
}

function assertFreeformTarget(html: string, id: string): void {
  const $ = load(html, { xmlMode: false });
  const node = nodeByBuilderId($, id);
  if (!node.length) throw new Error("Selected element no longer exists.");
  if (!node.parents("[data-builder-layout='freeform']").length) {
    throw new Error("Freeform positioning is only available inside a data-builder-layout=\"freeform\" container.");
  }
}

function applyEditorCommandToHtml(html: string, command: EditorCommand): string {
  if (command.type === "move") return applyMoveCommand(html, command);
  if (command.type === "set-html") return applyHtmlChange(html, command.id, command.html);
  if (command.type === "set-image") return applyImageChange(html, command.id, command.src, command.alt);
  if (command.type === "set-freeform-position") assertFreeformTarget(html, command.id);
  const ids = command.type === "set-style" ? command.ids : [command.id];
  let changes: Array<[string, string]>;
  if (command.type === "set-style") {
    changes = [[command.property, command.value]];
  } else {
    changes = [[`--builder-${command.breakpoint}-x`, command.x], [`--builder-${command.breakpoint}-y`, command.y]];
    if (command.width) changes.push([`--builder-${command.breakpoint}-width`, command.width]);
    if (command.height) changes.push([`--builder-${command.breakpoint}-height`, command.height]);
  }
  if (changes.some(([property, value]) => !/^[A-Za-z][A-Za-z0-9-]*$|^--builder-[a-z-]+$/.test(property) || /[;{}<>]/.test(value))) throw new Error("Unsafe style edit.");
  return applyStyleChanges(html, ids, changes);
}

/** A filesystem project transaction: copy active -> stage -> validate -> atomic rename -> SQLite promotion. */
export class AgenticProjectService {
  // The most recent staging directory per chat, live while a generation or
  // edit is in flight — lets a caller preview the agent's unvalidated,
  // in-progress work (see currentStagingDirectory) without waiting for it to
  // be promoted. Single most-recent entry is enough: this app never runs two
  // generations for the same chat concurrently.
  private readonly activeStaging = new Map<string, string>();

  constructor(private readonly root: string, private readonly storage: SiteBuilderStorage) {}

  async createStaging(chatId: string, expectedRevision?: number): Promise<{ path: string; baseRevision: number }> {
    const active = this.storage.activeRevision(chatId);
    const baseRevision = active?.revision ?? 0;
    if (expectedRevision !== undefined && expectedRevision !== baseRevision) throw new Error(`Revision conflict: expected ${expectedRevision}, current revision is ${baseRevision}.`);
    const staging = join(this.root, chatId, ".staging", randomUUID());
    await mkdir(staging, { recursive: true });
    if (active) await cp(projectPath(this.root, chatId, active.revision), staging, { recursive: true });
    this.activeStaging.set(chatId, staging);
    return { path: staging, baseRevision };
  }

  /** The live staging directory for a chat's in-progress generation or edit, if any. */
  currentStagingDirectory(chatId: string): string | undefined {
    return this.activeStaging.get(chatId);
  }

  /** Deletes an abandoned staging directory and clears it from the live-preview map. */
  async discardStaging(chatId: string, path: string): Promise<void> {
    await rm(path, { recursive: true, force: true });
    if (this.activeStaging.get(chatId) === path) this.activeStaging.delete(chatId);
  }

  async seed(chatId: string, manifest: AgenticManifest, pages: Record<string, string>): Promise<AgenticRevision> {
    const { path, baseRevision } = await this.createStaging(chatId, 0);
    await writeFile(join(path, "manifest.json"), JSON.stringify(manifest, null, 2));
    for (const [file, html] of Object.entries(pages)) {
      const target = resolve(path, file);
      if (!target.startsWith(resolve(path) + sep)) throw new ProjectValidationError("Unsafe seed file.");
      await mkdir(join(target, ".."), { recursive: true });
      await writeFile(target, html);
    }
    return this.promoteStaging(chatId, path, baseRevision, "seed");
  }

  async promoteStaging(chatId: string, staging: string, expectedRevision: number, source: AgenticRevision["source"]): Promise<AgenticRevision> {
    const manifest = await validateStaticProject(staging);
    await injectProjectBuilderIds(staging, manifest);
    const revision = expectedRevision + 1;
    const destination = projectPath(this.root, chatId, revision);
    await mkdir(join(destination, ".."), { recursive: true });
    await rename(staging, destination);
    const record: AgenticRevision = { chatId, revision, manifest, hash: await digestDirectory(destination), source, createdAt: new Date().toISOString() };
    try { this.storage.promoteRevision(record, expectedRevision); }
    catch (error) { await rm(destination, { recursive: true, force: true }); throw error; }
    if (this.activeStaging.get(chatId) === staging) this.activeStaging.delete(chatId);
    return record;
  }

  revisionDirectory(chatId: string, revision: number): string { return projectPath(this.root, chatId, revision); }

  /** Small, explicit manual-edit surface. The same staging/revision flow protects all editor writes. */
  async applyEditorCommand(chatId: string, expectedRevision: number, pageId: string, command: EditorCommand): Promise<AgenticRevision> {
    return this.applyEditorCommands(chatId, expectedRevision, pageId, [command]);
  }

  /** Applies a local edit draft in one staging transaction and promotes one revision. */
  async applyEditorCommands(chatId: string, expectedRevision: number, pageId: string, commands: EditorCommand[]): Promise<AgenticRevision> {
    if (!commands.length) throw new Error("Add at least one edit before saving.");
    const { path, baseRevision } = await this.createStaging(chatId, expectedRevision);
    try {
      const active = this.storage.activeRevision(chatId);
      const page = active?.manifest.pages.find((candidate) => candidate.id === pageId);
      if (!page) throw new Error("Unknown page.");
      const filename = join(path, page.file);
      // Legacy revisions may predate builder-owned decoration. Derive the
      // exact same deterministic IDs the preview uses before resolving this
      // command, then promotion records them permanently in the new revision.
      let html = injectBuilderIds(await readFile(filename, "utf8"), page.id);
      for (const command of commands) html = applyEditorCommandToHtml(html, command);
      await writeFile(filename, html);
      return await this.promoteStaging(chatId, path, baseRevision, "editor");
    } catch (error) {
      await this.discardStaging(chatId, path);
      throw error;
    }
  }
}
