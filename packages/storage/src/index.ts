import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import type { AgenticArtifact, AgenticRevision, BrandProfile, GenerationMode } from "@fe-site-builder/schema";

export type StoredChat = {
  id: string;
  title: string;
  mode: GenerationMode;
  activeStructuredSite?: unknown;
  agentic?: AgenticArtifact;
  createdAt: string;
  updatedAt: string;
};

export class RevisionConflictError extends Error {
  constructor(readonly expected: number, readonly actual: number) {
    super(`Revision conflict: expected ${expected}, current revision is ${actual}.`);
  }
}

/** SQLite is canonical persistence; this is deliberately server-only. */
export class SiteBuilderStorage {
  private readonly db: DatabaseSync;

  constructor(filename = ":memory:") {
    if (filename !== ":memory:") mkdirSync(dirname(filename), { recursive: true });
    this.db = new DatabaseSync(filename);
    this.migrate();
  }

  migrate(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY);
      CREATE TABLE IF NOT EXISTS chats (
        id TEXT PRIMARY KEY, title TEXT NOT NULL, mode TEXT NOT NULL,
        structured_site TEXT, agentic_artifact TEXT,
        created_at TEXT NOT NULL, updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS agentic_revisions (
        chat_id TEXT NOT NULL, revision INTEGER NOT NULL, manifest TEXT NOT NULL,
        hash TEXT NOT NULL, source TEXT NOT NULL, created_at TEXT NOT NULL,
        PRIMARY KEY(chat_id, revision),
        FOREIGN KEY(chat_id) REFERENCES chats(id) ON DELETE CASCADE
      );
      CREATE TABLE IF NOT EXISTS business_context (
        id INTEGER PRIMARY KEY CHECK (id = 1), profile TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      INSERT OR IGNORE INTO schema_migrations(version) VALUES (1);
      INSERT OR IGNORE INTO schema_migrations(version) VALUES (2);
    `);
  }

  createChat(input: Pick<StoredChat, "id" | "title"> & { mode?: GenerationMode; structuredSite?: unknown }): StoredChat {
    const now = new Date().toISOString();
    const mode = input.mode ?? "structured";
    this.db.prepare("INSERT INTO chats (id, title, mode, structured_site, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)")
      .run(input.id, input.title, mode, input.structuredSite === undefined ? null : JSON.stringify(input.structuredSite), now, now);
    return { id: input.id, title: input.title, mode, activeStructuredSite: input.structuredSite, createdAt: now, updatedAt: now };
  }

  getChat(id: string): StoredChat | undefined {
    const row = this.db.prepare("SELECT * FROM chats WHERE id = ?").get(id) as Record<string, unknown> | undefined;
    if (!row) return undefined;
    const revisions = this.listRevisions(id);
    return {
      id: String(row.id), title: String(row.title), mode: row.mode as GenerationMode,
      activeStructuredSite: row.structured_site ? JSON.parse(String(row.structured_site)) : undefined,
      agentic: row.agentic_artifact ? JSON.parse(String(row.agentic_artifact)) as AgenticArtifact : revisions.length
        ? { activeRevision: revisions.at(-1)!.revision, revisions } : undefined,
      createdAt: String(row.created_at), updatedAt: String(row.updated_at),
    };
  }

  listChats(): StoredChat[] {
    const rows = this.db.prepare("SELECT id FROM chats ORDER BY updated_at DESC").all() as Array<{ id: string }>;
    return rows.flatMap((row) => { const chat = this.getChat(row.id); return chat ? [chat] : []; });
  }

  setMode(id: string, mode: GenerationMode): void {
    this.db.prepare("UPDATE chats SET mode = ?, updated_at = ? WHERE id = ?").run(mode, new Date().toISOString(), id);
  }

  renameChat(id: string, title: string): void {
    this.db.prepare("UPDATE chats SET title = ?, updated_at = ? WHERE id = ?").run(title, new Date().toISOString(), id);
  }

  saveStructuredSite(id: string, site: unknown): void {
    this.db.prepare("UPDATE chats SET structured_site = ?, updated_at = ? WHERE id = ?")
      .run(JSON.stringify(site), new Date().toISOString(), id);
  }

  getBusinessContext(): BrandProfile {
    const row = this.db.prepare("SELECT profile FROM business_context WHERE id = 1").get() as { profile: string } | undefined;
    return row ? JSON.parse(row.profile) as BrandProfile : {};
  }

  saveBusinessContext(profile: BrandProfile): void {
    this.db.prepare("INSERT INTO business_context (id, profile, updated_at) VALUES (1, ?, ?) ON CONFLICT(id) DO UPDATE SET profile = excluded.profile, updated_at = excluded.updated_at")
      .run(JSON.stringify(profile), new Date().toISOString());
  }

  listRevisions(chatId: string): AgenticRevision[] {
    return (this.db.prepare("SELECT * FROM agentic_revisions WHERE chat_id = ? ORDER BY revision").all(chatId) as Array<Record<string, unknown>>)
      .map((row) => ({ chatId, revision: Number(row.revision), manifest: JSON.parse(String(row.manifest)), hash: String(row.hash), source: row.source as AgenticRevision["source"], createdAt: String(row.created_at) }));
  }

  activeRevision(chatId: string): AgenticRevision | undefined { return this.listRevisions(chatId).at(-1); }

  promoteRevision(revision: AgenticRevision, expectedRevision?: number): void {
    const current = this.activeRevision(revision.chatId)?.revision ?? 0;
    if (expectedRevision !== undefined && current !== expectedRevision) throw new RevisionConflictError(expectedRevision, current);
    if (revision.revision !== current + 1) throw new RevisionConflictError(current + 1, revision.revision);
    this.db.exec("BEGIN IMMEDIATE");
    try {
      this.db.prepare("INSERT INTO agentic_revisions (chat_id, revision, manifest, hash, source, created_at) VALUES (?, ?, ?, ?, ?, ?)")
        .run(revision.chatId, revision.revision, JSON.stringify(revision.manifest), revision.hash, revision.source, revision.createdAt);
      const artifact: AgenticArtifact = { activeRevision: revision.revision, revisions: this.listRevisions(revision.chatId) };
      this.db.prepare("UPDATE chats SET agentic_artifact = ?, updated_at = ? WHERE id = ?")
        .run(JSON.stringify(artifact), new Date().toISOString(), revision.chatId);
      this.db.exec("COMMIT");
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }

  close(): void { this.db.close(); }
}
