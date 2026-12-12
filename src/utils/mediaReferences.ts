/** Scan JSON-compatible project/draft data without allocating serialized copies.
 * Shared immutable history branches are visited only once per scan. */
export function collectBlobReferences(...roots: unknown[]): Set<string> {
  const found = new Set<string>();
  const seen = new WeakSet<object>();
  function visit(value: unknown): void {
    if (typeof value === 'string') { if (value.startsWith('blob:')) found.add(value); return; }
    if (!value || typeof value !== 'object' || seen.has(value)) return;
    seen.add(value);
    if (Array.isArray(value)) { for (const item of value) visit(item); return; }
    // Project snapshots and draft providers contain plain records, not binary payloads.
    if (ArrayBuffer.isView(value) || value instanceof ArrayBuffer || value instanceof Blob) return;
    for (const key of Object.keys(value)) visit((value as Record<string, unknown>)[key]);
  }
  for (const root of roots) visit(root);
  return found;
}
