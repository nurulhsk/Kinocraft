import { buildLocalDirectorPrompt, LOCAL_MODEL_ID, LOCAL_MODEL_NAME, LOCAL_MODEL_SIZE_MB, modelLoadProgressLabel } from './localDirector';

/**
 * Qwen3-1.7B on-device worker. Only spawned when the user
 * enables the Local director in PulseCut — model download is lazy,
 * progress is reported, and terminating the worker (toggle off /
 * timeout / done) frees the model from memory. Same CDN
 * Transformers.js route as the inbuilt Whisper worker.
 *
 * Load route (2026-12-23 abort fix): external-data model files,
 * real WebGPU adapter check, and a WASM q8 retry when WebGPU
 * loading fails — the old single-file model aborted in
 * onnxruntime-web and Qwen silently never ran.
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
    const progress_callback = (p: { status?: string; progress?: number; file?: string }) => {
      if (p.status === 'progress' && typeof p.progress === 'number') {
        self.postMessage({
          progress: modelLoadProgressLabel(cached, p.progress),
          percent: Math.round(p.progress),
        });
      }
    };
    // 'gpu' in navigator is not proof: request a real adapter.
    let adapter: unknown = null;
    try {
      const gpu = (navigator as Navigator & { gpu?: { requestAdapter(): Promise<unknown> } }).gpu;
      adapter = gpu ? await gpu.requestAdapter() : null;
    } catch { adapter = null; }
    let generator: Awaited<ReturnType<typeof pipeline>>;
    let device = 'wasm';
    if (adapter) {
      try {
        generator = await pipeline('text-generation', LOCAL_MODEL_ID, {
          device: 'webgpu', dtype: 'q4f16', progress_callback,
        });
        device = 'webgpu';
      } catch (webgpuError) {
        self.postMessage({
          progress: `${LOCAL_MODEL_NAME} WebGPU load failed (${webgpuError instanceof Error ? webgpuError.message.slice(0, 80) : 'error'}); retrying on WASM…`,
          percent: 0,
        });
        generator = await pipeline('text-generation', LOCAL_MODEL_ID, {
          device: 'wasm', dtype: 'q8', progress_callback,
        });
      }
    } else {
      generator = await pipeline('text-generation', LOCAL_MODEL_ID, {
        device: 'wasm', dtype: 'q8', progress_callback,
      });
    }
    // ONE shared model download/load serves every engine: PulseCut
    // direction + per-engine tuned decisions in a single run.
    // Long scripts run in batches of 6 scenes (whole script in every
    // prompt for story continuity) so JSON stays reliable on low-end.
    // Per-batch salvage: a failed/unusable batch is reported as an
    // empty batch and the next batch still runs; the client keeps
    // every usable scene and rule direction fills the gaps.
    const started = Date.now();
    const batches: { from: number; to: number; text: string; error?: string }[] = [];
    const BATCH = 6;
    for (let from = 0; from < captions.length; from += BATCH) {
      const to = Math.min(captions.length, from + BATCH);
      self.postMessage({ progress: `${LOCAL_MODEL_NAME} directing scenes ${from + 1}-${to} of ${captions.length} (all engines)…`, percent: 100 });
      try {
        const { system, user } = buildLocalDirectorPrompt(captions, { from, to });
        const output = await generator(
          [
            { role: 'system', content: system },
            { role: 'user', content: user },
          ],
          {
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
        batches.push({ from, to, text });
      } catch (batchError) {
        batches.push({
          from, to, text: '',
          error: batchError instanceof Error ? batchError.message : String(batchError),
        });
      }
    }
    self.postMessage({ batches, elapsedMs: Date.now() - started, device });
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : String(error) });
  }
};
