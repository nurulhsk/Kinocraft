/** Export-local cache of successful decodes, scoped to the actual DOM image.
 * A replaced node or changed resource must pass readiness again. */
export function createImageReadinessCache() {
  const ready = new WeakMap<HTMLImageElement, string>();
  return async (img: HTMLImageElement): Promise<void> => {
    const key = img.currentSrc || img.src;
    if (key && ready.get(img) === key && img.complete && img.naturalWidth > 0) return;
    ready.delete(img);
    await img.decode();
    if (key && (img.currentSrc || img.src) === key && img.complete && img.naturalWidth > 0) ready.set(img, key);
  };
}
