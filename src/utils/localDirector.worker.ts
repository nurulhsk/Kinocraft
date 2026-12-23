import { buildLocalDirectorPrompt, LOCAL_MODEL_ID, LOCAL_MODEL_NAME, LOCAL_MODEL_SIZE_MB, modelLoadProgressLabel } from './localDirector';

/**
 * Qwen3-1.7B on-device worker. Only spawned when the user
 * enables the Local director in PulseCut — model download is lazy,
 * progress is reported, and terminating the worker (toggle off /
 * timeout / done) frees the model from memory. Same CDN
 * Transformers.js route as the inbuilt Whisper worker.
 */
self.onmessage = async ({ data }: MessageEvent<{ captions: string[]; cached?: boolean }>) => {
  try {
    const captions = (data.captions ?? []).filter((c) => typeof c === 'string' && c.trim());
    if (!captions.length) throw Error('No script sentences to direct.');
    const cached = data.cached === true;
    self.postMessage({ progress: cached ? `Loading ${LOCAL_MODEL_NAME} director from cache (already downloaded)…` : `Loading ${LOCAL_MODEL_NAME} director (first use downloads ~${LOCAL_MODEL_SIZE_MB} MB, one time only)…`, percent: 0 });
    const url = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.2/dist/transformers.min.js';
    const { pipeline, env } = await import(/* @vite-ignore */ url);
    env.allowLocalModels = false;
    env.useBrowserCache = true; // downloaded once, stays cached
    const hasWebGpu = typeof navigator !== 'undefined' && 'gpu' in navigator;
    const progress_callback = (p: { status?: string; progress?: number; file?: string }) => {
      if (p.status === 'progress' && typeof p.progress === 'number') {
        self.postMessage({
          progress: modelLoadProgressLabel(cached, p.progress),
          percent: Math.round(p.progress),
        });
      }
    };
    const generator = await pipeline('text-generation', LOCAL_MODEL_ID, {
      device: hasWebGpu ? 'webgpu' : 'wasm',
      dtype: hasWebGpu ? 'q4f16' : 'q8',
      progress_callback,
    });
    // ONE shared model download/load serves every engine: PulseCut
    // direction + per-engine tuned decisions in a single run.
    // Long scripts run in batches of 8 scenes (whole script in every
    // prompt for story continuity) so JSON stays reliable on low-end.
    const started = Date.now();
    const rows: unknown[] = [];
    const BATCH = 6;
    for (let from = 0; from < captions.length; from += BATCH) {
      const to = Math.min(captions.length, from + BATCH);
      self.postMessage({ progress: `${LOCAL_MODEL_NAME} directing scenes ${from + 1}-${to} of ${captions.length} (all engines)…`, percent: 100 });
      const { system, user } = buildLocalDirectorPrompt(captions, { from, to });
      const output = await generator(
        [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
        {
          // Proposition + per-engine decisions + detailed scene plan
          // (layers/colours/composition/movement): ~340 tokens/scene.
          max_new_tokens: Math.min(2400, 140 + (to - from) * 340),
          do_sample: false,
          temperature: 0,
          repetition_penalty: 1.05,
        },
      );
      const generated = output?.[0]?.generated_text;
      const text = Array.isArray(generated)
        ? (generated[generated.length - 1]?.content ?? '')
        : String(generated ?? '');
      const stripped = text.replace(/<think>[\s\S]*?<\/think>/gi, '');
      const start = stripped.indexOf('[');
      const end = stripped.lastIndexOf(']');
      if (start < 0 || end <= start) throw Error(`unusable direction for scenes ${from + 1}-${to}`);
      const batch = JSON.parse(stripped.slice(start, end + 1).replace(/,\s*([}\]])/g, '$1'));
      if (!Array.isArray(batch) || batch.length !== to - from) {
        throw Error(`direction count mismatch for scenes ${from + 1}-${to}`);
      }
      rows.push(...batch);
    }
    self.postMessage({ text: JSON.stringify(rows), elapsedMs: Date.now() - started, device: hasWebGpu ? 'webgpu' : 'wasm' });
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : String(error) });
  }
};
