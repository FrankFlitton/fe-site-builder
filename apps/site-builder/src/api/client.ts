import type { AgenticArtifact, AgenticRevision, BrandProfile, EditorCommand, GenerationMode } from "@fe-site-builder/schema";
import { parseErrorResponse } from "@/lib/http";
import { readDelimitedFrames } from "@/lib/stream";

const apiOrigin = import.meta.env.VITE_API_ORIGIN ?? "http://app.portico.localhost:8787";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${apiOrigin}${path}`, { ...init, headers: { "content-type": "application/json", ...init?.headers } });
  if (!response.ok) throw new Error(await parseErrorResponse(response));
  return response.status === 204 ? undefined as T : response.json() as Promise<T>;
}

/** The wire shape of `GET /api/chats` (packages/storage's `StoredChat`, minus the structured-site payload this client doesn't need). Defined locally rather than importing the server-only storage package's type from browser code. */
export type RemoteChatSummary = {
  id: string;
  title: string;
  mode: GenerationMode;
  agentic?: AgenticArtifact;
  createdAt: string;
  updatedAt: string;
};

export const apiClient = {
  listChats: () => request<RemoteChatSummary[]>("/api/chats"),
  createChat: (title: string, mode: GenerationMode) => request<{ id: string }>("/api/chats", { method: "POST", body: JSON.stringify({ title, mode }) }),
  renameChat: (id: string, title: string) => request<void>(`/api/chats/${encodeURIComponent(id)}/title`, { method: "PUT", body: JSON.stringify({ title }) }),
  getBusinessContext: () => request<BrandProfile>("/api/business-context"),
  saveBusinessContext: (profile: BrandProfile) => request<void>("/api/business-context", { method: "PUT", body: JSON.stringify(profile) }),
  getChat: (id: string) => request<{ agentic?: AgenticArtifact }>(`/api/chats/${encodeURIComponent(id)}`),
  command: (id: string, expectedRevision: number, pageId: string, command: EditorCommand) => request<AgenticRevision>(`/api/chats/${encodeURIComponent(id)}/agentic/commands`, { method: "POST", body: JSON.stringify({ expectedRevision, pageId, command }) }),
  commands: (id: string, expectedRevision: number, pageId: string, commands: EditorCommand[]) => request<AgenticRevision>(`/api/chats/${encodeURIComponent(id)}/agentic/commands`, { method: "POST", body: JSON.stringify({ expectedRevision, pageId, commands }) }),
  async generate(id: string, prompt: string, expectedRevision: number | undefined, signal: AbortSignal, onEvent: (event: { type: string; data: unknown }) => void): Promise<void> {
    const response = await fetch(`${apiOrigin}/api/chats/${encodeURIComponent(id)}/agentic/generate`, {
      method: "POST", headers: { "content-type": "application/json" }, signal,
      body: JSON.stringify({ prompt, expectedRevision }),
    });
    if (!response.ok || !response.body) throw new Error(await parseErrorResponse(response));
    const dispatch = (frame: string) => {
      const eventType = /^event:\s*(.+)$/m.exec(frame)?.[1] ?? "message";
      const match = /(?:^|\n)data:\s*(.+)/.exec(frame);
      if (!match) return;
      const data: unknown = JSON.parse(match[1]);
      if (eventType === "error") throw new Error(typeof data === "object" && data !== null && "message" in data && typeof data.message === "string" ? data.message : "Agentic generation failed.");
      onEvent({ type: eventType, data });
    };
    for await (const frame of readDelimitedFrames(response.body.getReader(), "\n\n")) dispatch(frame);
  },
};
