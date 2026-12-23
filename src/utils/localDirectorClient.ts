import {
  parseLocalDirectionSalvage, LOCAL_DIRECTOR_ENABLED_KEY, LOCAL_MODEL_CACHE_NAMES, LOCAL_MODEL_NAME, modelWeightsCached, type LocalSceneDirection,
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
        if (LOCAL_MODEL_CACHE_NAMES.some(n => n && request.url.includes(n)) || /Qwen2\.5-0\.5B/i.test(request.url)) {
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

export const LOCAL_DIRECTOR_STATUS_KEY = 'kinocraft.localDirector.lastStatus';
/** Last run outcome, persisted so it stays visible after the
 * PulseCut modal closes on apply — no silent rule fallback. */
export function lastLocalDirectorStatus(): string {
  try { return localStorage.getItem(LOCAL_DIRECTOR_STATUS_KEY) ?? ''; } catch { return ''; }
}
function saveLocalDirectorStatus(status: string): void {
  try { localStorage.setItem(LOCAL_DIRECTOR_STATUS_KEY, status); } catch { /* best effort */ }
}

export interface LocalDirectorRunResult {
  /** Per-scene Qwen direction; null entries = rule fills that scene. */
  direction: (LocalSceneDirection | null)[] | null;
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
      const status = `${LOCAL_MODEL_NAME} model did NOT run (worker unavailable in this browser). This video used rule-based direction only — Qwen planning was not used.`; saveLocalDirectorStatus(status); resolve({ direction: null, status });
      return;
    }
    let settled = false;
    const finish = (result: LocalDirectorRunResult) => {
      if (settled) return;
      settled = true;
      saveLocalDirectorStatus(result.status);
      clearTimeout(timer);
      worker.terminate();
      resolve(result);
    };
    const timer = setTimeout(() => finish({
      direction: null,
      status: `${LOCAL_MODEL_NAME} model did NOT finish (timed out). This video used rule-based direction only — Qwen planning was not used.`,
    }), timeoutMs);
    worker.onmessage = ({ data }: MessageEvent<{
      progress?: string; error?: string; elapsedMs?: number; device?: string;
      batches?: { from: number; to: number; text: string; error?: string }[];
    }>) => {
      if (data.progress) { onProgress(data.progress); return; }
      if (data.error) {
        finish({ direction: null, status: `${LOCAL_MODEL_NAME} model did NOT run (${data.error.slice(0, 120)}). This video used rule-based direction only — Qwen planning was not used.` });
        return;
      }
      // Per-batch/per-scene salvage: keep every usable Qwen scene.
      const direction: (LocalSceneDirection | null)[] = Array(captions.length).fill(null);
      for (const batch of data.batches ?? []) {
        const rows = parseLocalDirectionSalvage(batch.text, batch.to - batch.from);
        rows.forEach((row, i) => { direction[batch.from + i] = row ? { ...row, index: batch.from + i } : null; });
      }
      const usable = direction.filter(Boolean).length;
      const secs = Math.round((data.elapsedMs ?? 0) / 1000);
      finish(usable
        ? {
            direction,
            elapsedMs: data.elapsedMs,
            status: usable === captions.length
              ? `${LOCAL_MODEL_NAME} read the whole script and planned all ${usable} scenes (${data.device ?? 'device'}, ${secs}s).`
              : `${LOCAL_MODEL_NAME} planned ${usable} of ${captions.length} scenes (${data.device ?? 'device'}, ${secs}s); rule direction filled the other ${captions.length - usable}.`,
          }
        : { direction: null, status: `${LOCAL_MODEL_NAME} ran but returned no usable scene plan. This video used rule-based direction only — Qwen planning was not used.` });
    };
    worker.onerror = () => finish({
      direction: null,
      status: `${LOCAL_MODEL_NAME} model did NOT run (worker failed). This video used rule-based direction only — Qwen planning was not used.`,
    });
    worker.postMessage({ captions: [...captions], cached });
  }));
}
