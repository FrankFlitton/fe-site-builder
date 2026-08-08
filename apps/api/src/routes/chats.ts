import { randomUUID } from "node:crypto";
import type { ServerResponse } from "node:http";
import type { GenerationMode } from "@fe-site-builder/schema";
import type { SiteBuilderStorage } from "@fe-site-builder/storage";
import { json, record } from "../http";

export function listChats(response: ServerResponse, storage: SiteBuilderStorage): void {
  json(response, 200, storage.listChats());
}

export function getChat(response: ServerResponse, storage: SiteBuilderStorage, id: string): void {
  const chat = storage.getChat(id);
  chat ? json(response, 200, chat) : json(response, 404, { error: "Chat not found" });
}

export function createChat(response: ServerResponse, storage: SiteBuilderStorage, input: unknown): void {
  const parsed = record(input);
  if (!parsed || typeof parsed.title !== "string") return json(response, 400, { error: "title is required" });
  const mode: GenerationMode = parsed.mode === "agentic" ? "agentic" : "structured";
  json(response, 201, storage.createChat({ id: randomUUID(), title: parsed.title, mode }));
}

export function setMode(response: ServerResponse, storage: SiteBuilderStorage, id: string, input: unknown): void {
  const parsed = record(input);
  if (!storage.getChat(id) || !parsed || (parsed.mode !== "structured" && parsed.mode !== "agentic")) {
    return json(response, 400, { error: "Valid chat and mode required" });
  }
  storage.setMode(id, parsed.mode);
  json(response, 204, undefined);
}

export function renameChat(response: ServerResponse, storage: SiteBuilderStorage, id: string, input: unknown): void {
  const parsed = record(input);
  const title = typeof parsed?.title === "string" ? parsed.title.trim().slice(0, 120) : "";
  if (!storage.getChat(id) || !title) return json(response, 400, { error: "A chat title is required" });
  storage.renameChat(id, title);
  json(response, 204, undefined);
}
