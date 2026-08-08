import { cp, mkdir, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import { createHash, randomUUID } from "node:crypto";
import { join, relative, resolve, sep } from "node:path";
import { isAgenticManifest, type AgenticManifest, type AgenticRevision, type EditorCommand } from "@fe-site-builder/schema";
import type { SiteBuilderStorage } from "@fe-site-builder/storage";
import { ALLOWED_FILES } from "./constants";
import { injectBuilderIds } from "./builderIds";
import { diffChangedElementIds } from "./changedElements";
import { applyEditorCommandToHtml } from "./editorCommands";
import { checkPageContent } from "./validator";

export class ProjectValidationError extends Error {}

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
    // Only an agent run gets a diff: manual editor commands already carry
    // exact element ids client-side, and there's nothing to diff against on
    // the very first revision.
    const changedElementIds = source === "agent"
      ? await this.computeChangedElementIds(chatId, expectedRevision, staging, manifest)
      : undefined;
    const revision = expectedRevision + 1;
    const destination = projectPath(this.root, chatId, revision);
    await mkdir(join(destination, ".."), { recursive: true });
    await rename(staging, destination);
    const record: AgenticRevision = { chatId, revision, manifest, hash: await digestDirectory(destination), source, createdAt: new Date().toISOString(), changedElementIds };
    try { this.storage.promoteRevision(record, expectedRevision); }
    catch (error) { await rm(destination, { recursive: true, force: true }); throw error; }
    if (this.activeStaging.get(chatId) === staging) this.activeStaging.delete(chatId);
    return record;
  }

  /**
   * Diffs each page shared between the previous revision and the newly
   * staged one, keyed by page id — a one-shot signal for the builder to
   * flash what an agent run actually touched. Not persisted (see
   * AgenticRevision.changedElementIds); the previous revision's own
   * directory is read directly rather than through `this.storage`, since
   * that's the exact revision this promotion supersedes, independent of
   * whatever `storage.activeRevision` reports by the time this runs.
   */
  private async computeChangedElementIds(
    chatId: string,
    expectedRevision: number,
    staging: string,
    manifest: AgenticManifest,
  ): Promise<Record<string, string[]> | undefined> {
    if (expectedRevision < 1) return undefined;
    const previousDirectory = projectPath(this.root, chatId, expectedRevision);
    let previousManifest: AgenticManifest;
    try {
      previousManifest = JSON.parse(await readFile(join(previousDirectory, "manifest.json"), "utf8")) as AgenticManifest;
    } catch {
      return undefined;
    }
    const previousFileByPageId = new Map(previousManifest.pages.map((page) => [page.id, page.file]));
    const result: Record<string, string[]> = {};
    for (const page of manifest.pages) {
      const previousFile = previousFileByPageId.get(page.id);
      // A brand-new page has nothing to diff against — it's new content,
      // not a "changed" region within existing content.
      if (!previousFile) continue;
      const [previousHtml, newHtml] = await Promise.all([
        readFile(join(previousDirectory, previousFile), "utf8"),
        readFile(join(staging, page.file), "utf8"),
      ]);
      const ids = diffChangedElementIds(previousHtml, newHtml);
      if (ids.length) result[page.id] = ids;
    }
    return Object.keys(result).length ? result : undefined;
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
