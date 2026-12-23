import {
  parseLocalDirection, LOCAL_DIRECTOR_ENABLED_KEY, LOCAL_MODEL_ID, modelWeightsCached, type LocalSceneDirection,
} from './localDirector';

/**
 * Client side of the optional Local director. Default OFF; the worker
 * (and therefore the ~1426 MB model download) only starts when the
 * user enables it and builds scenes. Toggle off terminates any
 * worker and deletes the model's Cache Storage entries — fully
 * removed, rule-based direction untouched. Whisper's cache entries
 * are never touched (only local model URLs are deleted).
 */

export function localDirectorEnabled(): boolean {
  try { return localStorage.getItem(LOCAL_DIRECTOR_ENABLED_KEY) === '1'; } catch { return false; }
}

export async function setLocalDirectorEnabled(enabled: boolean): Promise<void> {
  try {
    if (enabled) localStorage.setItem(LOCAL_DIRECTOR_ENABLED_KEY, '1');
    else localStorage.removeItem(LOCAL_DIRECTOR_ENABLED_KEY);
  } catch { /* storage unavailable: stays off */ }
  if (!enabled) await removeLocalModelCache();
  else { try { await navigator.storage?.persist?.(); } catch { /* best effort */ } }
}

/** Delete only local model model entries from Cache Storage. */
export async function removeLocalModelCache(): Promise<number> {
  let removed = 0;
  try {
    if (typeof caches === 'undefined') return 0;
    for (const name of await caches.keys()) {
      const cache = await caches.open(name);
      for (const request of await cache.keys()) {
        const modelName = LOCAL_MODEL_ID.split('/').pop() ?? '';
        if ((modelName && request.url.includes(modelName)) || /Qwen2\.5-0\.5B/i.test(request.url)) {
          if (await cache.delete(request)) removed++;
        }
      }
    }
  } catch { /* cache API unavailable */ }
  return removed;
}

/** Is the model already downloaded in this browser? */
export async function localModelCached(): Promise<boolean> {
  try {
    if (typeof caches === 'undefined') return false;
    const urls: string[] = [];
    for (const name of await caches.keys()) {
      const cache = await caches.open(name);
      for (const r of await cache.keys()) urls.push(r.url);
    }
    return modelWeightsCached(urls);
  } catch { return false; }
}

export interface LocalDirectorRunResult {
  direction: LocalSceneDirection[] | null;
  /** Human-readable outcome for the PulseCut status line. */
  status: string;
  elapsedMs?: number;
}

/**
 * Run local model over the whole script once. Never throws: failure,
 * timeout or invalid JSON returns direction=null and PulseCut
 * continues with rule-based direction.
 */
export function runLocalDirector(
  captions: readonly string[],
  onProgress: (message: string) => void,
  timeoutMs = 10 * 60 * 1000,
): Promise<LocalDirectorRunResult> {
  return localModelCached().then((cached) => new Promise<LocalDirectorRunResult>((resolve) => {
    let worker: Worker;
    try {
      worker = new Worker(new URL('./localDirector.worker.ts', import.meta.url), { type: 'module' });
    } catch {
      resolve({ direction: null, status: 'Local director unavailable in this browser; using rule-based direction.' });
      return;
    }
    let settled = false;
    const finish = (result: LocalDirectorRunResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      worker.terminate();
      resolve(result);
    };
    const timer = setTimeout(() => finish({
      direction: null,
      status: 'Local director timed out; using rule-based direction.',
    }), timeoutMs);
    worker.onmessage = ({ data }: MessageEvent<{
      progress?: string; text?: string; error?: string; elapsedMs?: number; device?: string;
    }>) => {
      if (data.progress) { onProgress(data.progress); return; }
      if (data.error) {
        finish({ direction: null, status: `Local director failed (${data.error.slice(0, 120)}); using rule-based direction.` });
        return;
      }
      const direction = parseLocalDirection(data.text ?? '', captions.length);
      finish(direction
        ? {
            direction,
            elapsedMs: data.elapsedMs,
            status: `Local director read the whole script (${data.device ?? 'device'}, ${Math.round((data.elapsedMs ?? 0) / 1000)}s).`,
          }
        : { direction: null, status: 'Local director returned unusable direction; using rule-based direction.' });
    };
    worker.onerror = () => finish({
      direction: null,
      status: 'Local director worker failed; using rule-based direction.',
    });
    worker.postMessage({ captions: [...captions], cached });
  }));
}
