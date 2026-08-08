/** Internal to the package — not part of the public `index.ts` surface. */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
