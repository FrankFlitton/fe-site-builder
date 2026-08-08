import { createServer } from "node:http";
import { join } from "node:path";
import { AgenticProjectService, type AgentRunner } from "@fe-site-builder/agentic-engine";
import { RevisionConflictError, SiteBuilderStorage } from "@fe-site-builder/storage";
import { applyCorsHeaders, json, readJsonBody } from "./http";
import { revisionHost, servePreview } from "./preview";
import * as businessContextRoutes from "./routes/businessContext";
import * as chatsRoutes from "./routes/chats";
import * as agenticRoutes from "./routes/agentic";

type ApiOptions = {
  dataDirectory: string;
  builderOrigin: string;
  storage?: SiteBuilderStorage;
  agentRunner?: AgentRunner;
};

/** Node HTTP boundary. It owns disk, SQLite, and provider adapters; never the browser. */
export function createApiServer(options: ApiOptions) {
  const storage = options.storage ?? new SiteBuilderStorage(join(options.dataDirectory, "site-builder.sqlite"));
  const projects = new AgenticProjectService(join(options.dataDirectory, "chat-projects"), storage);
  const previewDeps = { projects, storage, builderOrigin: options.builderOrigin };

  const server = createServer(async (request, response) => {
    applyCorsHeaders(response, request.headers.origin, options.builderOrigin);
    if (request.method === "OPTIONS") { response.writeHead(204); return response.end(); }
    const url = new URL(request.url ?? "/", `http://${request.headers.host ?? "localhost"}`);
    const parts = url.pathname.split("/").filter(Boolean).map(decodeURIComponent);
    try {
      const hostedRevision = revisionHost(request.headers.host);
      if (hostedRevision && request.method === "GET") {
        return await servePreview(response, hostedRevision.chatId, hostedRevision.revision, parts[0], parts.slice(1), previewDeps);
      }
      if (request.method === "GET" && url.pathname === "/health") return json(response, 200, { ok: true });
      if (request.method === "GET" && url.pathname === "/api/chats") return chatsRoutes.listChats(response, storage);
      if (request.method === "GET" && url.pathname === "/api/business-context") return businessContextRoutes.getBusinessContext(response, storage);
      if (request.method === "PUT" && url.pathname === "/api/business-context") {
        return businessContextRoutes.saveBusinessContext(response, storage, await readJsonBody(request));
      }
      if (request.method === "POST" && url.pathname === "/api/chats") {
        return chatsRoutes.createChat(response, storage, await readJsonBody(request));
      }
      if (parts[0] === "api" && parts[1] === "chats" && parts.length === 3 && request.method === "GET") {
        return chatsRoutes.getChat(response, storage, parts[2]);
      }
      if (parts[0] === "api" && parts[1] === "chats" && parts[3] === "mode" && request.method === "PUT") {
        return chatsRoutes.setMode(response, storage, parts[2], await readJsonBody(request));
      }
      if (parts[0] === "api" && parts[1] === "chats" && parts[3] === "title" && request.method === "PUT") {
        return chatsRoutes.renameChat(response, storage, parts[2], await readJsonBody(request));
      }
      if (parts[0] === "api" && parts[1] === "chats" && parts[3] === "agentic" && parts[4] === "seed" && request.method === "POST") {
        return await agenticRoutes.seed(response, projects, parts[2], await readJsonBody(request));
      }
      if (parts[0] === "api" && parts[1] === "chats" && parts[3] === "agentic" && parts[4] === "commands" && request.method === "POST") {
        return await agenticRoutes.applyCommands(response, projects, parts[2], await readJsonBody(request));
      }
      if (parts[0] === "api" && parts[1] === "chats" && parts[3] === "agentic" && parts[4] === "generate" && request.method === "POST") {
        return await agenticRoutes.generate(response, projects, storage, options.agentRunner, parts[2], await readJsonBody(request));
      }
      // Legacy path fallback. Local previews use <chat-id>--<revision>.localhost.
      if (parts[0] === "preview" && parts.length >= 4 && request.method === "GET") {
        const [_, chatId, revisionPart, pageOrAsset, ...rest] = parts;
        const revision = revisionPart === "draft" ? "draft" : Number(revisionPart);
        return await servePreview(response, chatId, revision, pageOrAsset, rest, previewDeps, `/preview/${encodeURIComponent(chatId)}/${revisionPart}/`);
      }
      return json(response, 404, { error: "Not found" });
    } catch (error) {
      if (error instanceof RevisionConflictError) return json(response, 409, { error: error.message, currentRevision: error.actual });
      return json(response, 400, { error: error instanceof Error ? error.message : "Unknown error" });
    }
  });
  return { server, storage, projects };
}
