import { createServer, request as requestUpstream } from "node:http";

const port = Number(process.env.PREVIEW_HOST_PORT ?? 8788);
const upstream = new URL(process.env.PREVIEW_API_ORIGIN ?? "http://localhost:8787");
const revisionHost = /^[0-9a-f-]+--(draft|[1-9]\d*)\.localhost(?::\d+)?$/i;

/** Local-only origin boundary: API owns validated project files; this exposes each revision (or the agent's live "draft" staging directory) on its own origin. */
const server = createServer((incoming, outgoing) => {
  if (!revisionHost.test(incoming.headers.host ?? "")) {
    outgoing.writeHead(404, { "content-type": "application/json; charset=utf-8" });
    outgoing.end(JSON.stringify({ error: "Use <chat-id>--<revision>.localhost (or <chat-id>--draft.localhost) for previews." }));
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

server.listen(port, () => console.log(`Preview host listening on http://<chat-id>--<revision>.localhost:${port}`));
