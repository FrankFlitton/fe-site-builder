import { createApiServer } from "./index";
import { resolve } from "node:path";

const port = Number(process.env.API_PORT ?? 8787);
const service = createApiServer({
  dataDirectory: process.env.SITE_BUILDER_DATA_DIR ?? resolve(import.meta.dirname, "../../../data"),
  builderOrigin: process.env.BUILDER_ORIGIN ?? "http://localhost:5173",
});
service.server.listen(port, () => console.log(`Site Builder API listening on http://localhost:${port}`));
