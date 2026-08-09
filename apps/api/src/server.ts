import { createApiServer } from "./index";
import { resolve } from "node:path";
import { config } from "dotenv";
import { ClaudeAgentRunner } from "@fe-site-builder/agentic-engine";

const repoRoot = resolve(import.meta.dirname, "../../..");
config({ path: resolve(repoRoot, ".env"), quiet: true });

const port = Number(process.env.API_PORT ?? 8787);
const service = createApiServer({
  dataDirectory: process.env.SITE_BUILDER_DATA_DIR ?? resolve(repoRoot, "data"),
  builderOrigin: process.env.BUILDER_ORIGIN ?? "http://portico.localhost:5173",
  agentRunner: process.env.ANTHROPIC_API_KEY
    ? new ClaudeAgentRunner(process.env.ANTHROPIC_API_KEY, process.env.CLAUDE_AGENT_MODEL ?? "haiku", process.env.PEXELS_API_KEY)
    : undefined,
});
service.server.on("error", (error: NodeJS.ErrnoException) => {
  if (error.code === "EADDRINUSE") {
    console.error(`Site Builder API: port ${port} is already in use — stop whatever else is running (another \`npm run dev\`?) or set API_PORT to a free port.`);
    process.exit(1);
  }
  throw error;
});
service.server.listen(port, () => console.log(`Site Builder API listening on http://app.portico.localhost:${port}`));
