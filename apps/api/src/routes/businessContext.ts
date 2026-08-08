import type { ServerResponse } from "node:http";
import { isBrandProfile } from "@fe-site-builder/schema";
import type { SiteBuilderStorage } from "@fe-site-builder/storage";
import { json } from "../http";

export function getBusinessContext(response: ServerResponse, storage: SiteBuilderStorage): void {
  json(response, 200, storage.getBusinessContext());
}

export function saveBusinessContext(response: ServerResponse, storage: SiteBuilderStorage, input: unknown): void {
  if (!isBrandProfile(input)) return json(response, 400, { error: "Valid business context is required" });
  storage.saveBusinessContext(input);
  json(response, 204, undefined);
}
