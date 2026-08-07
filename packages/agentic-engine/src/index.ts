import { cp, mkdir, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import { createHash, randomUUID } from "node:crypto";
import { join, relative, resolve, sep } from "node:path";
import { isAgenticManifest, type AgenticManifest, type AgenticRevision, type EditorCommand } from "@fe-site-builder/schema";
import type { SiteBuilderStorage } from "@fe-site-builder/storage";

const ALLOWED_FILES = /^(manifest\.json|pages\/[A-Za-z0-9][A-Za-z0-9._-]*\.html|styles\/[A-Za-z0-9][A-Za-z0-9._-]*\.css|assets\/[A-Za-z0-9][A-Za-z0-9._-]*\.(?:avif|gif|jpe?g|png|svg|webp|woff2))$/i;

export class ProjectValidationError extends Error {}

export type AgentRunRequest = { prompt: string; projectDir: string; chatId: string; revision: number };
export interface AgentRunner { run(request: AgentRunRequest): AsyncIterable<{ type: "status" | "message"; text: string }>; }

/** Explicit capability boundary for a future Claude Agent SDK adapter. */
export const agentSkillCatalog = [
  { name: "project", purpose: "Read, list, search, write, and edit only files inside the staging project." },
  { name: "design", purpose: "Use static HTML, local CSS, semantic tokens, and stable builder IDs." },
  { name: "validation", purpose: "Finish with manifest.json and at least one valid page." },
] as const;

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
    if (/<script\b|\bon\w+\s*=|<iframe\b|<object\b|<embed\b/i.test(html)) throw new ProjectValidationError(`${page.file} contains executable or embedded content.`);
    if (!/data-builder-id\s*=\s*["'][A-Za-z0-9_-]+["']/i.test(html)) throw new ProjectValidationError(`${page.file} must include at least one stable data-builder-id.`);
  }
  return parsed;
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
  constructor(private readonly root: string, private readonly storage: SiteBuilderStorage) {}

  async createStaging(chatId: string, expectedRevision?: number): Promise<{ path: string; baseRevision: number }> {
    const active = this.storage.activeRevision(chatId);
    const baseRevision = active?.revision ?? 0;
    if (expectedRevision !== undefined && expectedRevision !== baseRevision) throw new Error(`Revision conflict: expected ${expectedRevision}, current revision is ${baseRevision}.`);
    const staging = join(this.root, chatId, ".staging", randomUUID());
    await mkdir(staging, { recursive: true });
    if (active) await cp(projectPath(this.root, chatId, active.revision), staging, { recursive: true });
    return { path: staging, baseRevision };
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
    const revision = expectedRevision + 1;
    const destination = projectPath(this.root, chatId, revision);
    await mkdir(join(destination, ".."), { recursive: true });
    await rename(staging, destination);
    const record: AgenticRevision = { chatId, revision, manifest, hash: await digestDirectory(destination), source, createdAt: new Date().toISOString() };
    try { this.storage.promoteRevision(record, expectedRevision); }
    catch (error) { await rm(destination, { recursive: true, force: true }); throw error; }
    return record;
  }

  revisionDirectory(chatId: string, revision: number): string { return projectPath(this.root, chatId, revision); }

  /** Small, explicit manual-edit surface. The same staging/revision flow protects all editor writes. */
  async applyEditorCommand(chatId: string, expectedRevision: number, pageId: string, command: EditorCommand): Promise<AgenticRevision> {
    const { path, baseRevision } = await this.createStaging(chatId, expectedRevision);
    const active = this.storage.activeRevision(chatId);
    const page = active?.manifest.pages.find((candidate) => candidate.id === pageId);
    if (!page) { await rm(path, { recursive: true, force: true }); throw new Error("Unknown page."); }
    if (command.type === "move") { await rm(path, { recursive: true, force: true }); throw new Error("Move commands require the DOM editor adapter and are not yet enabled."); }
    const filename = join(path, page.file);
    let html = await readFile(filename, "utf8");
    const id = command.type === "set-style" ? command.ids[0] : command.id;
    const changes = command.type === "set-style"
      ? [[command.property, command.value]]
      : [[`--builder-${command.breakpoint}-x`, command.x], [`--builder-${command.breakpoint}-y`, command.y], ...(command.width ? [[`--builder-${command.breakpoint}-width`, command.width]] : []), ...(command.height ? [[`--builder-${command.breakpoint}-height`, command.height]] : [])];
    if (changes.some(([property, value]) => !/^[A-Za-z][A-Za-z0-9-]*$|^--builder-[a-z-]+$/.test(property) || /[;{}<>]/.test(value))) throw new Error("Unsafe style edit.");
    const node = new RegExp(`(<[A-Za-z][^>]*data-builder-id=["']${id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}["'][^>]*)(>)`, "i");
    if (!node.test(html)) { await rm(path, { recursive: true, force: true }); throw new Error("Selected element no longer exists."); }
    html = html.replace(node, (_whole, opening: string, close: string) => {
      const style = /\sstyle=["']([^"']*)["']/.exec(opening);
      const next = `${style?.[1] ? `${style[1].trim().replace(/;?$/, ";")} ` : ""}${changes.map(([property, value]) => `${property}: ${value};`).join(" ")}`;
      return `${style ? opening.replace(style[0], ` style="${next}"`) : `${opening} style="${next}"`}${close}`;
    });
    await writeFile(filename, html);
    return this.promoteStaging(chatId, path, baseRevision, "editor");
  }
}
