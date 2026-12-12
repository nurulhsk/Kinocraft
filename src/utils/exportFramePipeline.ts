/** At most one upload and one frame preparation are active. Uploads stay strictly ordered. */
export async function runExportFramePipeline<T>(
  count: number,
  prepare: (index: number) => Promise<T>,
  upload: (index: number, frame: T) => Promise<void>,
  signal?: AbortSignal,
): Promise<void> {
  if (!Number.isSafeInteger(count) || count < 0) throw new Error('Invalid frame count');
  signal?.throwIfAborted();
  if (!count) return;
  let frame: T = await prepare(0);
  for (let i = 0; i < count; i++) {
    signal?.throwIfAborted();
    // Promise callbacks also capture synchronous failures. Wait for both operations
    // before releasing the canvas or cancelling the server session.
    const sent = Promise.resolve().then(() => upload(i, frame));
    const next = Promise.resolve().then(() => i + 1 < count ? prepare(i + 1) : undefined);
    const [sentResult, nextResult] = await Promise.allSettled([sent, next]);
    if (sentResult.status === 'rejected') throw sentResult.reason;
    if (nextResult.status === 'rejected') throw nextResult.reason;
    signal?.throwIfAborted();
    if (i + 1 < count) frame = nextResult.value as T;
  }
}
