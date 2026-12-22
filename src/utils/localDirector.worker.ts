import { buildLocalDirectorPrompt, LOCAL_MODEL_ID, LOCAL_MODEL_NAME, LOCAL_MODEL_SIZE_MB } from './localDirector';

/**
 * Qwen3-1.7B on-device worker. Only spawned when the user
 * enables the Local director in PulseCut — model download is lazy,
 * progress is reported, and terminating the worker (toggle off /
 * timeout / done) frees the model from memory. Same CDN
 * Transformers.js route as the inbuilt Whisper worker.
 */
self.onmessage = async ({ data }: MessageEvent<{ captions: string[] }>) => {
  try {
    const captions = (data.captions ?? []).filter((c) => typeof c === 'string' && c.trim());
    if (!captions.length) throw Error('No script sentences to direct.');
    self.postMessage({ progress: `Loading ${LOCAL_MODEL_NAME} director (first use downloads ~${LOCAL_MODEL_SIZE_MB} MB)…`, percent: 0 });
    const url = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.2/dist/transformers.min.js';
    const { pipeline, env } = await import(/* @vite-ignore */ url);
    env.allowLocalModels = false;
    const hasWebGpu = typeof navigator !== 'undefined' && 'gpu' in navigator;
    const progress_callback = (p: { status?: string; progress?: number; file?: string }) => {
      if (p.status === 'progress' && typeof p.progress === 'number') {
        self.postMessage({
          progress: `Downloading ${LOCAL_MODEL_NAME} model… ${Math.round(p.progress)}%`,
          percent: Math.round(p.progress),
        });
      }
    };
    const generator = await pipeline('text-generation', LOCAL_MODEL_ID, {
      device: hasWebGpu ? 'webgpu' : 'wasm',
      dtype: hasWebGpu ? 'q4f16' : 'q8',
      progress_callback,
    });
    self.postMessage({ progress: `${LOCAL_MODEL_NAME} is reading the whole script…`, percent: 100 });
    const { system, user } = buildLocalDirectorPrompt(captions);
    const started = Date.now();
    const output = await generator(
      [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
      {
        // ~90 tokens per scene of compact JSON, capped for low-end devices.
        max_new_tokens: Math.min(1600, 120 + captions.length * 90),
        do_sample: false,
        temperature: 0,
        repetition_penalty: 1.05,
      },
    );
    const generated = output?.[0]?.generated_text;
    const text = Array.isArray(generated)
      ? (generated[generated.length - 1]?.content ?? '')
      : String(generated ?? '');
    self.postMessage({ text, elapsedMs: Date.now() - started, device: hasWebGpu ? 'webgpu' : 'wasm' });
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : String(error) });
  }
};
