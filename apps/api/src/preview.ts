import { readFile } from "node:fs/promises";
import { createHash, randomUUID } from "node:crypto";
import { extname, join, resolve } from "node:path";
import type { ServerResponse } from "node:http";
import type { AgenticProjectService } from "@fe-site-builder/agentic-engine";
import { previewRuntimeSource } from "@fe-site-builder/preview-runtime";
import { isAgenticManifest, type AgenticManifest } from "@fe-site-builder/schema";
import type { SiteBuilderStorage } from "@fe-site-builder/storage";
import { json } from "./http";
import { MIME_TYPES, REVISION_HOST_PATTERN } from "./constants";

export function mimeType(path: string): string {
  return MIME_TYPES[extname(path)] ?? "application/octet-stream";
}

export function revisionHost(host: string | undefined): { chatId: string; revision: number | "draft" } | undefined {
  const hostname = host?.split(":")[0]?.toLowerCase();
  const match = REVISION_HOST_PATTERN.exec(hostname ?? "");
  if (!match) return undefined;
  return { chatId: match[1], revision: match[2] === "draft" ? "draft" : Number(match[2]) };
}

export function injectPreviewRuntime(source: string, runtime: string, baseHref?: string): string {
  const base = baseHref ? `<base href="${baseHref}">` : "";
  let html = source;
  if (base) {
    if (/<head\s*>/i.test(html)) html = html.replace(/<head\s*>/i, `<head>${base}`);
    else if (/<html[^>]*>/i.test(html)) html = html.replace(/<html[^>]*>/i, (tag) => `${tag}<head>${base}</head>`);
    else html = `<!doctype html><html><head>${base}</head><body>${html}</body></html>`;
  }
  return /<\/body\s*>/i.test(html) ? html.replace(/<\/body\s*>/i, `${runtime}</body>`) : `${html}${runtime}`;
}

// Shown in the draft iframe the instant a generation starts, before the
// agent has written anything a real preview could render — a brand-new
// chat's staging directory starts out completely empty (an existing
// chat's is seeded with a copy of its last revision instead, so this only
// ever appears for a chat's very first run). Replaced the moment the
// agent's first Write lands and the panel reloads.
// Icon matches the lucide "sparkles" glyph used for the same state in the
// React app's own empty-canvas treatment (AgenticPreview.tsx) — this stub is
// a separate, framework-free HTML document (no build step, no Tailwind), so
// it's hand-matched here rather than shared.
const DRAFT_STUB_SPARKLE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#18181b" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594z"/><path d="M20 2v4"/><path d="M22 4h-4"/><circle cx="4" cy="20" r="2"/></svg>`;

export function draftStub(response: ServerResponse): void {
  response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
  response.end(`<!doctype html><html><head><style>
html,body{margin:0;height:100%}
body{display:grid;place-items:center;font-family:system-ui,-apple-system,sans-serif;color:#71717a;background-color:#fafafa;background-image:radial-gradient(#e4e4e7 1px,transparent 1px);background-size:14px 14px}
.stub{display:flex;flex-direction:column;align-items:center;gap:12px}
.stub-icon{display:flex;align-items:center;justify-content:center;width:40px;height:40px;border:1px solid #e4e4e7;border-radius:4px;background:#fff}
.stub p{margin:0;font-size:14px}
</style></head><body><div class="stub"><span class="stub-icon">${DRAFT_STUB_SPARKLE_SVG}</span><p>Generating your site…</p></div></body></html>`);
}

export type ServePreviewDeps = {
  projects: AgenticProjectService;
  storage: SiteBuilderStorage;
  builderOrigin: string;
};

export async function servePreview(
  response: ServerResponse,
  chatId: string,
  revision: number | "draft",
  pageOrAsset: string | undefined,
  rest: string[],
  deps: ServePreviewDeps,
  baseHref?: string,
): Promise<void> {
  const { projects, storage, builderOrigin } = deps;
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
    response.writeHead(200, { "content-type": mimeType(target), "cache-control": "private, max-age=60" });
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
  const runtime = `<script nonce="${nonce}">${previewRuntimeSource({ pageId: page.id, parentOrigin: builderOrigin, theme: manifest.theme, pages: manifest.pages.map(({ id, path }) => ({ id, path })) })}</script>`;
  const html = injectPreviewRuntime(source, runtime, baseHref);
  response.writeHead(200, { "content-type": "text/html; charset=utf-8", "content-security-policy": `default-src 'none'; img-src 'self' data: https://images.pexels.com; style-src 'self' 'unsafe-inline'; font-src 'self'; script-src 'nonce-${nonce}'; base-uri 'self'; form-action 'none'` });
  response.end(html);
}
