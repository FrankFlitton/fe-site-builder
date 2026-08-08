import type { AgenticArtifact, AgenticRevision, BrandProfile, EditorCommand, GenerationMode } from "@fe-site-builder/schema";

const apiOrigin = import.meta.env.VITE_API_ORIGIN ?? "http://localhost:8787";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${apiOrigin}${path}`, { ...init, headers: { "content-type": "application/json", ...init?.headers } });
  if (!response.ok) throw new Error((await response.json().catch(() => ({ error: response.statusText }))).error);
  return response.status === 204 ? undefined as T : response.json() as Promise<T>;
}

export const apiClient = {
  createChat: (title: string, mode: GenerationMode) => request<{ id: string }>("/api/chats", { method: "POST", body: JSON.stringify({ title, mode }) }),
  renameChat: (id: string, title: string) => request<void>(`/api/chats/${encodeURIComponent(id)}/title`, { method: "PUT", body: JSON.stringify({ title }) }),
  saveBusinessContext: (profile: BrandProfile) => request<void>("/api/business-context", { method: "PUT", body: JSON.stringify(profile) }),
  getChat: (id: string) => request<{ agentic?: AgenticArtifact }>(`/api/chats/${encodeURIComponent(id)}`),
  command: (id: string, expectedRevision: number, pageId: string, command: EditorCommand) => request<AgenticRevision>(`/api/chats/${encodeURIComponent(id)}/agentic/commands`, { method: "POST", body: JSON.stringify({ expectedRevision, pageId, command }) }),
  commands: (id: string, expectedRevision: number, pageId: string, commands: EditorCommand[]) => request<AgenticRevision>(`/api/chats/${encodeURIComponent(id)}/agentic/commands`, { method: "POST", body: JSON.stringify({ expectedRevision, pageId, commands }) }),
  async generate(id: string, prompt: string, expectedRevision: number | undefined, signal: AbortSignal, onEvent: (event: { type: string; data: unknown }) => void): Promise<void> {
    const response = await fetch(`${apiOrigin}/api/chats/${encodeURIComponent(id)}/agentic/generate`, {
      method: "POST", headers: { "content-type": "application/json" }, signal,
      body: JSON.stringify({ prompt, expectedRevision }),
    });
    if (!response.ok || !response.body) throw new Error((await response.json().catch(() => ({ error: response.statusText }))).error);
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    const dispatch = (frame: string) => {
      const eventType = /^event:\s*(.+)$/m.exec(frame)?.[1] ?? "message";
      const match = /(?:^|\n)data:\s*(.+)/.exec(frame);
      if (!match) return;
      const data: unknown = JSON.parse(match[1]);
      if (eventType === "error") throw new Error(typeof data === "object" && data !== null && "message" in data && typeof data.message === "string" ? data.message : "Agentic generation failed.");
      onEvent({ type: eventType, data });
    };
    while (true) {
      const { done, value } = await reader.read();
      buffer += decoder.decode(value, { stream: !done });
      let boundary: number;
      while ((boundary = buffer.indexOf("\n\n")) >= 0) {
        const frame = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary + 2);
        dispatch(frame);
      }
      if (done) { if (buffer.trim()) dispatch(buffer); break; }
    }
  },
};
