import type { AgenticArtifact, AgenticRevision, EditorCommand, GenerationMode } from "@fe-site-builder/schema";

const apiOrigin = import.meta.env.VITE_API_ORIGIN ?? "http://localhost:8787";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${apiOrigin}${path}`, { ...init, headers: { "content-type": "application/json", ...init?.headers } });
  if (!response.ok) throw new Error((await response.json().catch(() => ({ error: response.statusText }))).error);
  return response.status === 204 ? undefined as T : response.json() as Promise<T>;
}

export const apiClient = {
  createChat: (title: string, mode: GenerationMode) => request<{ id: string }>("/api/chats", { method: "POST", body: JSON.stringify({ title, mode }) }),
  getChat: (id: string) => request<{ agentic?: AgenticArtifact }>(`/api/chats/${encodeURIComponent(id)}`),
  command: (id: string, expectedRevision: number, pageId: string, command: EditorCommand) => request<AgenticRevision>(`/api/chats/${encodeURIComponent(id)}/agentic/commands`, { method: "POST", body: JSON.stringify({ expectedRevision, pageId, command }) }),
};
