import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { readFile } from "node:fs/promises";
import { createHash, randomUUID } from "node:crypto";
import { extname, join, resolve } from "node:path";
import { AgenticProjectService, ProjectValidationError, type AgentRunner } from "@fe-site-builder/agentic-engine";
import { previewRuntimeSource } from "@fe-site-builder/preview-runtime";
import { isAgenticManifest, isBrandProfile, isEditorCommand, type AgenticManifest, type AgenticRevision, type GenerationMode } from "@fe-site-builder/schema";
import { RevisionConflictError, SiteBuilderStorage } from "@fe-site-builder/storage";

type ApiOptions = {
  dataDirectory: string;
  builderOrigin: string;
  storage?: SiteBuilderStorage;
  agentRunner?: AgentRunner;
};

// Bounded same-session retries when the agent's final output fails static
// validation (see the /agentic/generate handler) — a safety net behind the
// agent's own self-check, not the primary defense against it.
const AGENTIC_VALIDATION_RETRY_ATTEMPTS = 2;

function json(response: ServerResponse, status: number, value: unknown): void {
  response.writeHead(status, { "content-type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(value));
}

async function body(request: IncomingMessage): Promise<unknown> {
  let raw = "";
  for await (const chunk of request) raw += String(chunk);
  if (!raw) return {};
  try { return JSON.parse(raw); } catch { throw new Error("Request body must be JSON."); }
}

function record(value: unknown): Record<string, unknown> | undefined { return typeof value === "object" && value !== null ? value as Record<string, unknown> : undefined; }
function mime(path: string): string { return ({ ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".woff2": "font/woff2" } as Record<string, string>)[extname(path)] ?? "application/octet-stream"; }

function revisionHost(host: string | undefined): { chatId: string; revision: number | "draft" } | undefined {
  const hostname = host?.split(":")[0]?.toLowerCase();
  const match = /^([0-9a-f-]+)--(draft|[1-9]\d*)\.localhost$/.exec(hostname ?? "");
  if (!match) return undefined;
  return { chatId: match[1], revision: match[2] === "draft" ? "draft" : Number(match[2]) };
}

function injectPreviewRuntime(source: string, runtime: string, baseHref?: string): string {
  const base = baseHref ? `<base href="${baseHref}">` : "";
  let html = source;
  if (base) {
    if (/<head\s*>/i.test(html)) html = html.replace(/<head\s*>/i, `<head>${base}`);
    else if (/<html[^>]*>/i.test(html)) html = html.replace(/<html[^>]*>/i, (tag) => `${tag}<head>${base}</head>`);
    else html = `<!doctype html><html><head>${base}</head><body>${html}</body></html>`;
  }
  return /<\/body\s*>/i.test(html) ? html.replace(/<\/body\s*>/i, `${runtime}</body>`) : `${html}${runtime}`;
}

/** Node HTTP boundary. It owns disk, SQLite, and provider adapters; never the browser. */
export function createApiServer(options: ApiOptions) {
  const storage = options.storage ?? new SiteBuilderStorage(join(options.dataDirectory, "site-builder.sqlite"));
  const projects = new AgenticProjectService(join(options.dataDirectory, "chat-projects"), storage);
  // Shown in the draft iframe the instant a generation starts, before the
  // agent has written anything a real preview could render — a brand-new
  // chat's staging directory starts out completely empty (an existing
  // chat's is seeded with a copy of its last revision instead, so this only
  // ever appears for a chat's very first run). Replaced the moment the
  // agent's first Write lands and the panel reloads.
  const draftStub = (response: ServerResponse): void => {
    response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    response.end("<!doctype html><html><body style=\"margin:0;height:100vh;display:grid;place-items:center;font-family:system-ui,-apple-system,sans-serif;color:#9ca3af;background:#fafafa\"><p>Generating your site…</p></body></html>");
  };
  const servePreview = async (response: ServerResponse, chatId: string, revision: number | "draft", pageOrAsset: string | undefined, rest: string[], baseHref?: string): Promise<void> => {
    const isDraft = revision === "draft";
    let base: string;
    let manifest: AgenticManifest;
    if (isDraft) {
      // The agent's staging directory for its in-progress run — unvalidated,
      // and overwritten file-by-file as it works. See AgenticProjectService's
      // activeStaging map. Read fresh on every request; there's no promoted
      // SQLite row to consult here.
      const staging = projects.currentStagingDirectory(chatId);
      if (!staging) return draftStub(response);
      base = staging;
      let parsed: unknown;
      try { parsed = JSON.parse(await readFile(join(base, "manifest.json"), "utf8")); }
      catch { return draftStub(response); }
      if (!isAgenticManifest(parsed)) return draftStub(response);
      manifest = parsed;
    } else {
      base = projects.revisionDirectory(chatId, revision);
      const active = storage.listRevisions(chatId).find((item) => item.revision === revision);
      if (!active || !Number.isSafeInteger(revision) || revision < 1) return json(response, 404, { error: "Preview revision not found" });
      manifest = active.manifest;
    }
    if (pageOrAsset === "assets" || pageOrAsset === "styles") {
      const relativePath = [pageOrAsset, ...rest].join("/");
      const target = resolve(base, relativePath);
      if (!target.startsWith(resolve(base) + "/")) return json(response, 400, { error: "Unsafe path" });
      // A staging manifest can arrive before the stylesheet or image it
      // references. That is a normal intermediate state while the agent is
      // streaming files, not an API error (and must never reject the HTTP
      // handler, which would bring down Node's server process).
      let content: Buffer;
      try { content = await readFile(target); }
      catch { return json(response, 404, { error: "Preview asset not found" }); }
      response.writeHead(200, { "content-type": mime(target), "cache-control": "private, max-age=60" });
      response.end(content);
      return;
    }
    const requestedPath = `/${[pageOrAsset, ...rest].join("/")}`;
    const page = manifest.pages.find((candidate) => candidate.id === pageOrAsset || candidate.path === requestedPath)
      ?? (pageOrAsset === undefined ? manifest.pages.find((candidate) => candidate.id === manifest.entryPageId) : undefined);
    if (!page) return isDraft ? draftStub(response) : json(response, 404, { error: "Preview page not found" });
    let source: string;
    try { source = await readFile(join(base, page.file), "utf8"); }
    catch { return isDraft ? draftStub(response) : json(response, 404, { error: "Preview page not found" }); }
    const nonce = createHash("sha256").update(randomUUID()).digest("base64");
    const runtime = `<script nonce="${nonce}">${previewRuntimeSource({ pageId: page.id, parentOrigin: options.builderOrigin, theme: manifest.theme, pages: manifest.pages.map(({ id, path }) => ({ id, path })) })}</script>`;
    const html = injectPreviewRuntime(source, runtime, baseHref);
    response.writeHead(200, { "content-type": "text/html; charset=utf-8", "content-security-policy": `default-src 'none'; img-src 'self' data: https://images.pexels.com; style-src 'self' 'unsafe-inline'; font-src 'self'; script-src 'nonce-${nonce}'; base-uri 'self'; form-action 'none'` });
    response.end(html);
  };
  const server = createServer(async (request, response) => {
    const requestOrigin = request.headers.origin;
    const allowedOrigin = requestOrigin === options.builderOrigin || /^http:\/\/localhost:\d+$/.test(requestOrigin ?? "")
      ? requestOrigin ?? options.builderOrigin : options.builderOrigin;
    response.setHeader("access-control-allow-origin", allowedOrigin);
    response.setHeader("access-control-allow-methods", "GET, POST, PUT, OPTIONS");
    response.setHeader("access-control-allow-headers", "content-type");
    if (request.method === "OPTIONS") { response.writeHead(204); return response.end(); }
    const url = new URL(request.url ?? "/", `http://${request.headers.host ?? "localhost"}`);
    const parts = url.pathname.split("/").filter(Boolean).map(decodeURIComponent);
    try {
      const hostedRevision = revisionHost(request.headers.host);
      if (hostedRevision && request.method === "GET") {
        return await servePreview(response, hostedRevision.chatId, hostedRevision.revision, parts[0], parts.slice(1));
      }
      if (request.method === "GET" && url.pathname === "/health") return json(response, 200, { ok: true });
      if (request.method === "GET" && url.pathname === "/api/chats") return json(response, 200, storage.listChats());
      if (request.method === "GET" && url.pathname === "/api/business-context") return json(response, 200, storage.getBusinessContext());
      if (request.method === "PUT" && url.pathname === "/api/business-context") {
        const input = await body(request);
        if (!isBrandProfile(input)) return json(response, 400, { error: "Valid business context is required" });
        storage.saveBusinessContext(input);
        return json(response, 204, undefined);
      }
      if (request.method === "POST" && url.pathname === "/api/chats") {
        const input = record(await body(request));
        if (!input || typeof input.title !== "string") return json(response, 400, { error: "title is required" });
        const mode: GenerationMode = input.mode === "agentic" ? "agentic" : "structured";
        return json(response, 201, storage.createChat({ id: randomUUID(), title: input.title, mode }));
      }
      if (parts[0] === "api" && parts[1] === "chats" && parts.length === 3 && request.method === "GET") {
        const chat = storage.getChat(parts[2]); return chat ? json(response, 200, chat) : json(response, 404, { error: "Chat not found" });
      }
      if (parts[0] === "api" && parts[1] === "chats" && parts[3] === "mode" && request.method === "PUT") {
        const input = record(await body(request));
        if (!storage.getChat(parts[2]) || !input || (input.mode !== "structured" && input.mode !== "agentic")) return json(response, 400, { error: "Valid chat and mode required" });
        storage.setMode(parts[2], input.mode); return json(response, 204, undefined);
      }
      if (parts[0] === "api" && parts[1] === "chats" && parts[3] === "title" && request.method === "PUT") {
        const input = record(await body(request));
        const title = typeof input?.title === "string" ? input.title.trim().slice(0, 120) : "";
        if (!storage.getChat(parts[2]) || !title) return json(response, 400, { error: "A chat title is required" });
        storage.renameChat(parts[2], title); return json(response, 204, undefined);
      }
      if (parts[0] === "api" && parts[1] === "chats" && parts[3] === "agentic" && parts[4] === "seed" && request.method === "POST") {
        const input = record(await body(request));
        if (!input || !isAgenticManifest(input.manifest) || !record(input.pages)) return json(response, 400, { error: "Valid manifest and pages are required" });
        const pageInput = record(input.pages)!;
        const pages = Object.fromEntries(Object.entries(pageInput).filter((entry): entry is [string, string] => typeof entry[1] === "string"));
        return json(response, 201, await projects.seed(parts[2], input.manifest, pages));
      }
      if (parts[0] === "api" && parts[1] === "chats" && parts[3] === "agentic" && parts[4] === "commands" && request.method === "POST") {
        const input = record(await body(request));
        const commands = input && Array.isArray(input.commands) ? input.commands : input?.command === undefined ? undefined : [input.command];
        if (!input || typeof input.expectedRevision !== "number" || typeof input.pageId !== "string"
          || !commands?.length || !commands.every(isEditorCommand)) return json(response, 400, { error: "expectedRevision, pageId and one or more valid commands are required" });
        return json(response, 201, await projects.applyEditorCommands(parts[2], input.expectedRevision, input.pageId, commands));
      }
      if (parts[0] === "api" && parts[1] === "chats" && parts[3] === "agentic" && parts[4] === "generate" && request.method === "POST") {
        const input = record(await body(request));
        if (!input || typeof input.prompt !== "string") return json(response, 400, { error: "prompt is required" });
        if (!options.agentRunner) return json(response, 501, { error: "Claude Agent SDK adapter is not configured on this API server." });
        const expectedRevision = typeof input.expectedRevision === "number" ? input.expectedRevision : storage.activeRevision(parts[2])?.revision ?? 0;
        const staging = await projects.createStaging(parts[2], expectedRevision);
        const controller = new AbortController();
        response.once("close", () => controller.abort());
        response.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache", connection: "keep-alive" });
        const send = (event: string, data: unknown) => response.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
        try {
          const businessContext = storage.getBusinessContext();
          let revision: AgenticRevision | undefined;
          let prompt = input.prompt;
          // The agent has its own validator MCP tool and is instructed to
          // self-check before finishing (see agentic-engine's site-validator
          // skill), so this loop is a safety net for whatever it still
          // misses, not the primary defense. Only a validation failure is
          // worth a same-session retry with the specific error fed back —
          // any other error (network, abort, a genuine generation failure)
          // propagates immediately, same as before.
          for (let attempt = 1; attempt <= AGENTIC_VALIDATION_RETRY_ATTEMPTS; attempt++) {
            for await (const event of options.agentRunner.run({ prompt, projectDir: staging.path, chatId: parts[2], revision: staging.baseRevision + 1, businessContext, signal: controller.signal })) send(event.type, event);
            try {
              revision = await projects.promoteStaging(parts[2], staging.path, staging.baseRevision, "agent");
              break;
            } catch (error) {
              if (!(error instanceof ProjectValidationError) || attempt === AGENTIC_VALIDATION_RETRY_ATTEMPTS) throw error;
              prompt = `Your last output failed validation: ${error.message}\n\nRead the affected file(s) and fix this specific problem — keep everything else as it was.`;
              send("status", { text: "That didn't pass validation — fixing it…" });
            }
          }
          send("agentic-revision", revision);
        } catch (error) {
          await projects.discardStaging(parts[2], staging.path);
          send("error", { message: error instanceof Error ? error.message : "Agent generation failed", recoverable: true });
        }
        return response.end();
      }
      // Legacy path fallback. Local previews use <chat-id>--<revision>.localhost.
      if (parts[0] === "preview" && parts.length >= 4 && request.method === "GET") {
        const [_, chatId, revisionPart, pageOrAsset, ...rest] = parts;
        const revision = revisionPart === "draft" ? "draft" : Number(revisionPart);
        return await servePreview(response, chatId, revision, pageOrAsset, rest, `/preview/${encodeURIComponent(chatId)}/${revisionPart}/`);
      }
      return json(response, 404, { error: "Not found" });
    } catch (error) {
      if (error instanceof RevisionConflictError) return json(response, 409, { error: error.message, currentRevision: error.actual });
      return json(response, 400, { error: error instanceof Error ? error.message : "Unknown error" });
    }
  });
  return { server, storage, projects };
}
