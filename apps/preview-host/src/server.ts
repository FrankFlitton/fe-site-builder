import { createServer, request as requestUpstream } from "node:http";
import { DEFAULT_PREVIEW_API_ORIGIN, DEFAULT_PREVIEW_HOST_PORT, REVISION_HOST_PATTERN } from "./constants.js";

const port = Number(process.env.PREVIEW_HOST_PORT ?? DEFAULT_PREVIEW_HOST_PORT);
const upstream = new URL(process.env.PREVIEW_API_ORIGIN ?? DEFAULT_PREVIEW_API_ORIGIN);

/** Local-only origin boundary: API owns validated project files; this exposes each revision (or the agent's live "draft" staging directory) on its own origin. */
const server = createServer((incoming, outgoing) => {
  if (!REVISION_HOST_PATTERN.test(incoming.headers.host ?? "")) {
    outgoing.writeHead(404, { "content-type": "application/json; charset=utf-8" });
    outgoing.end(JSON.stringify({ error: "Use <chat-id>--<revision>.portico.localhost (or <chat-id>--draft.portico.localhost) for previews." }));
    return;
  }
  const proxy = requestUpstream({
    protocol: upstream.protocol,
    hostname: upstream.hostname,
    port: upstream.port,
    method: incoming.method,
    path: incoming.url,
    headers: { ...incoming.headers, host: incoming.headers.host },
  }, (response) => {
    outgoing.writeHead(response.statusCode ?? 502, response.headers);
    response.pipe(outgoing);
  });
  proxy.on("error", () => {
    if (!outgoing.headersSent) outgoing.writeHead(502, { "content-type": "application/json; charset=utf-8" });
    outgoing.end(JSON.stringify({ error: "Preview API is unavailable." }));
  });
  incoming.pipe(proxy);
});

server.on("error", (error: NodeJS.ErrnoException) => {
  if (error.code === "EADDRINUSE") {
    console.error(`Preview host: port ${port} is already in use — stop whatever else is running (another \`npm run dev\`?) or set PREVIEW_HOST_PORT to a free port.`);
    process.exit(1);
  }
  throw error;
});
server.listen(port, () => console.log(`Preview host listening on http://<chat-id>--<revision>.portico.localhost:${port}`));
