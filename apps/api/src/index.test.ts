import { get, type Server } from "node:http";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { SiteBuilderStorage } from "@fe-site-builder/storage";
import { createApiServer } from "./index";

async function request(server: Server, path: string): Promise<{ status: number; body: string }> {
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Test server did not bind to a TCP port.");
  return new Promise((resolve, reject) => {
    const request = get({ host: "127.0.0.1", port: address.port, path }, (response) => {
      let body = "";
      response.setEncoding("utf8");
      response.on("data", (chunk: string) => { body += chunk; });
      response.on("end", () => resolve({ status: response.statusCode ?? 0, body }));
    });
    request.on("error", reject);
  });
}

describe("draft preview streaming", () => {
  it("returns 404 for an asset that has not been written yet without taking down the API", async () => {
    const dataDirectory = await mkdtemp(join(tmpdir(), "site-builder-api-"));
    const storage = new SiteBuilderStorage();
    storage.createChat({ id: "chat", title: "Acme", mode: "agentic" });
    const service = createApiServer({ dataDirectory, builderOrigin: "http://localhost:5173", storage });
    const staging = await service.projects.createStaging("chat", 0);
    await writeFile(join(staging.path, "manifest.json"), JSON.stringify({
      version: 1,
      name: "Acme",
      entryPageId: "home",
      pages: [{ id: "home", path: "/", title: "Home", file: "pages/home.html" }],
    }));
    await new Promise<void>((resolve) => service.server.listen(0, "127.0.0.1", resolve));

    try {
      const missingAsset = await request(service.server, "/preview/chat/draft/styles/site.css");
      expect(missingAsset).toEqual({ status: 404, body: JSON.stringify({ error: "Preview asset not found" }) });

      // The request above mirrors the race where an HTML Write lands before
      // its stylesheet. A follow-up request proves the rejected read did not
      // escape the async HTTP handler and kill the server.
      const preview = await request(service.server, "/preview/chat/draft/home");
      expect(preview.status).toBe(200);
      expect(preview.body).toContain("Generating your site");
    } finally {
      await new Promise<void>((resolve, reject) => service.server.close((error) => error ? reject(error) : resolve()));
      storage.close();
      await rm(dataDirectory, { recursive: true, force: true });
    }
  });
});
