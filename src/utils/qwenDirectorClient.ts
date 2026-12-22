import {
  parseQwenDirection, QWEN_ENABLED_KEY, type QwenSceneDirection,
} from './qwenDirector';

/**
 * Client side of the optional Qwen director. Default OFF; the worker
 * (and therefore the ~483 MB model download) only starts when the
 * user enables it and builds scenes. Toggle off terminates any
 * worker and deletes the model's Cache Storage entries — fully
 * removed, rule-based direction untouched. Whisper's cache entries
 * are never touched (only Qwen URLs are deleted).
 */

export function qwenDirectorEnabled(): boolean {
  try { return localStorage.getItem(QWEN_ENABLED_KEY) === '1'; } catch { return false; }
}

export async function setQwenDirectorEnabled(enabled: boolean): Promise<void> {
  try {
    if (enabled) localStorage.setItem(QWEN_ENABLED_KEY, '1');
    else localStorage.removeItem(QWEN_ENABLED_KEY);
  } catch { /* storage unavailable: stays off */ }
  if (!enabled) await removeQwenModelCache();
}

/** Delete only Qwen model entries from Cache Storage. */
export async function removeQwenModelCache(): Promise<number> {
  let removed = 0;
  try {
    if (typeof caches === 'undefined') return 0;
    for (const name of await caches.keys()) {
      const cache = await caches.open(name);
      for (const request of await cache.keys()) {
        if (/Qwen2\.5-0\.5B/i.test(request.url)) {
          if (await cache.delete(request)) removed++;
        }
      }
    }
  } catch { /* cache API unavailable */ }
  return removed;
}

export interface QwenRunResult {
  direction: QwenSceneDirection[] | null;
  /** Human-readable outcome for the PulseCut status line. */
  status: string;
  elapsedMs?: number;
}

/**
 * Run Qwen over the whole script once. Never throws: failure,
 * timeout or invalid JSON returns direction=null and PulseCut
 * continues with rule-based direction.
 */
export function runQwenDirector(
  captions: readonly string[],
  onProgress: (message: string) => void,
  timeoutMs = 10 * 60 * 1000,
): Promise<QwenRunResult> {
  return new Promise((resolve) => {
    let worker: Worker;
    try {
      worker = new Worker(new URL('./qwenDirector.worker.ts', import.meta.url), { type: 'module' });
    } catch {
      resolve({ direction: null, status: 'Qwen director unavailable in this browser; using rule-based direction.' });
      return;
    }
    let settled = false;
    const finish = (result: QwenRunResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      worker.terminate();
      resolve(result);
    };
    const timer = setTimeout(() => finish({
      direction: null,
      status: 'Qwen director timed out; using rule-based direction.',
    }), timeoutMs);
    worker.onmessage = ({ data }: MessageEvent<{
      progress?: string; text?: string; error?: string; elapsedMs?: number; device?: string;
    }>) => {
      if (data.progress) { onProgress(data.progress); return; }
      if (data.error) {
        finish({ direction: null, status: `Qwen director failed (${data.error.slice(0, 120)}); using rule-based direction.` });
        return;
      }
      const direction = parseQwenDirection(data.text ?? '', captions.length);
      finish(direction
        ? {
            direction,
            elapsedMs: data.elapsedMs,
            status: `Qwen director read the whole script (${data.device ?? 'device'}, ${Math.round((data.elapsedMs ?? 0) / 1000)}s).`,
          }
        : { direction: null, status: 'Qwen director returned unusable direction; using rule-based direction.' });
    };
    worker.onerror = () => finish({
      direction: null,
      status: 'Qwen director worker failed; using rule-based direction.',
    });
    worker.postMessage({ captions: [...captions] });
  });
}
