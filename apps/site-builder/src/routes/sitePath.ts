/** Canonical, shareable route for a locally persisted site thread. */
export function sitePath(siteId: string, version?: number): string {
  const base = `/sites/${encodeURIComponent(siteId)}`;
  return version === undefined ? base : `${base}/${version}`;
}

export function parseSiteVersion(value: string | undefined): number | undefined {
  if (!value) return undefined;
  const version = Number(value);
  return Number.isSafeInteger(version) && version > 0 ? version : undefined;
}
