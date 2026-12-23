import {engineReviewAssistantText} from './engineLocalReviewProtocol';
import { assertDirectorCaptions, chooseLocalDirectorBackend, directLocalBatches, LOCAL_DIRECTOR_BATCH_SIZE, LOCAL_MODEL_ID, LOCAL_MODEL_NAME, LOCAL_REVIEW_MAX_NEW_TOKENS, localDirectorMaxNewTokens, modelLoadProgressLabel, type LocalWebGpuProbe } from './localDirector';

/**
 * Qwen3-1.7B on-device worker. Only spawned when the user
 * enables the Local director in PulseCut — model download is lazy,
 * progress is reported, and terminating the worker (toggle off /
 * timeout / done) frees the model from memory. Same CDN
 * Transformers.js route as the inbuilt Whisper worker.
 */
let sharedGenerator:((messages:any,options:any)=>Promise<unknown>)|undefined;
let running=false;
self.onmessage = async ({ data }: MessageEvent<{ captions?: string[]; cached?: boolean; review?:{system:string;user:string};requestId?:number }>) => {
 const requestId=data?.requestId;
 const respond=(payload:Record<string,unknown>)=>self.postMessage({...payload,requestId});
 if(!Number.isSafeInteger(requestId)){respond({error:'Invalid local director request identity.'});return;}
 if(running){respond({error:'Engine review worker is busy.'});return;}
 running=true;
  const heartbeatStarted=Date.now();
  let phase='loading model';
  const heartbeat=setInterval(()=>respond({progress:`${LOCAL_MODEL_NAME} ${phase}… elapsed ${Math.round((Date.now()-heartbeatStarted)/1000)}s (slow GPU is still working, not crashed)`}),20000);
  try {
    if(data.review){
      if(!sharedGenerator)throw Error('Local review requested without loaded director.');
      respond({progress:'Qwen reviewing actual engine parameters…'});
      const output=await sharedGenerator([{role:'system',content:data.review.system},{role:'user',content:data.review.user}],{max_new_tokens:LOCAL_REVIEW_MAX_NEW_TOKENS,do_sample:false,temperature:0,repetition_penalty:1.05});
      respond({reviewText:engineReviewAssistantText(output)});return;
    }
    if(sharedGenerator)throw Error('Local model already initialized.');
    const captions = data.captions ?? [];
    assertDirectorCaptions(captions);
    // The client hint can report the other quantization. Inspect actual cache
    // URLs in this worker after selecting a compatible backend.
    const cacheUrls: string[] = [];
    try {
      if (typeof caches !== 'undefined') {
        // Transformers.js v3.7.2 uses this named cache.
        const cacheName = 'transformers-cache';
        if ((await caches.keys()).includes(cacheName)) {
          for (const request of await (await caches.open(cacheName)).keys()) cacheUrls.push(request.url);
        }
      }
    } catch { /* browser storage can be unavailable */ }
    const gpu = typeof navigator !== 'undefined' ? (navigator as unknown as { gpu?: LocalWebGpuProbe }).gpu : undefined;
    const backend = await chooseLocalDirectorBackend(gpu, cacheUrls);
    const cached = backend.cachedWeights;
    if (!cached && typeof navigator !== 'undefined' && navigator.onLine === false) {
      throw Error(`Qwen ${backend.dtype} weights are not cached; connect before the first opted-in download.`);
    }
    if (!cached) {
      try {
        const estimate = await navigator.storage?.estimate?.();
        if (typeof estimate?.quota === 'number' && typeof estimate.usage === 'number' &&
            estimate.quota - estimate.usage < backend.sizeMb * 1_000_000) {
          throw Error(`Insufficient browser storage for ~${backend.sizeMb} MB Qwen weights.`);
        }
      } catch (error) {
        if (error instanceof Error && error.message.startsWith('Insufficient browser storage')) throw error;
      }
    }
    respond({ progress: cached
      ? `Loading ${LOCAL_MODEL_NAME} ${backend.device} (compatible weights found in cache; runtime files may still need network)…`
      : `Loading ${LOCAL_MODEL_NAME} ${backend.device} (may fetch ~${backend.sizeMb} MB weights)…`, percent: 0 });
    const url = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.2/dist/transformers.min.js';
    const { pipeline, env } = await import(/* @vite-ignore */ url);
    env.allowLocalModels = false;
    env.useBrowserCache = typeof caches !== 'undefined';
    let lastFileProgress=-Infinity;
    const progress_callback = (p: { status?: string; progress?: number; file?: string }) => {
      if (p.status === 'progress' && typeof p.progress === 'number'&&Number.isFinite(p.progress)) {
        const now=Date.now();if(now-lastFileProgress<500)return;lastFileProgress=now;
        const percent=Math.min(100,Math.max(0,p.progress));
        respond({
          progress: modelLoadProgressLabel(cached, percent),
          percent: Math.round(percent),
        });
      }
    };
    let generator: any;
    let actualDevice: string = backend.device;
    try {
      generator = await pipeline('text-generation', LOCAL_MODEL_ID, {
        device: backend.device,
        dtype: backend.dtype,
        progress_callback,
      });
    } catch (loadError) {
      // WebGPU load failure (adapter present but allocation/abort):
      // retry once on WASM q8 instead of giving up silently.
      if (backend.device !== 'webgpu') throw loadError;
      respond({ progress: `${LOCAL_MODEL_NAME} WebGPU load failed (${loadError instanceof Error ? loadError.message.slice(0, 80) : 'error'}); retrying on WASM…`, percent: 0 });
      generator = await pipeline('text-generation', LOCAL_MODEL_ID, {
        device: 'wasm', dtype: 'q8', progress_callback,
      });
      actualDevice = 'wasm';
    }
    sharedGenerator=generator;
    // ONE shared model download/load serves every engine (warm cache
    // retained across runs — weights download once). Compact rows in
    // batches of 4 (whole script in every prompt for story
    // continuity); partial rows are posted after every batch so a
    // client timeout keeps the scenes already planned.
    const started = Date.now();
    const totalBatches = Math.ceil(captions.length / LOCAL_DIRECTOR_BATCH_SIZE);
    const batchDurationsMs: number[] = [];
    let batchStartedAt = started;
    const elapsedSec = () => Math.round((Date.now() - started) / 1000);
    const etaText = (batchesDone: number) => {
      const remaining = totalBatches - batchesDone;
      if (remaining <= 0) return 'ETA 0s';
      if (!batchDurationsMs.length) return 'ETA estimating…';
      const avgMs = batchDurationsMs.reduce((a, b) => a + b, 0) / batchDurationsMs.length;
      return `ETA ~${Math.round((avgMs * remaining) / 1000)}s`;
    };
    phase='directing scenes';
    const runBatches=()=>directLocalBatches(captions, async ({ system, user }, { from, to }) => {
      return generator(
        [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
        {
          // Compact schema: ~120 output tokens per scene.
          max_new_tokens: localDirectorMaxNewTokens(to - from),
          do_sample: false,
          temperature: 0,
          repetition_penalty: 1.05,
        },
      );
    }, (from, to) => {
      batchStartedAt = Date.now();
      const batch = Math.floor(from / LOCAL_DIRECTOR_BATCH_SIZE) + 1;
      respond({
        progress: `${LOCAL_MODEL_NAME} directing batch ${batch}/${totalBatches} (scenes ${from + 1}-${to} of ${captions.length}) · elapsed ${elapsedSec()}s · ${etaText(batch - 1)}`,
        percent: Math.round((from / captions.length) * 100),
      });
    }, (partialRows, from, to) => {
      batchDurationsMs.push(Date.now() - batchStartedAt);
      const batch = Math.floor(from / LOCAL_DIRECTOR_BATCH_SIZE) + 1;
      respond({
        partialText: JSON.stringify(partialRows),
        progress: `${LOCAL_MODEL_NAME} batch ${batch}/${totalBatches} done (scenes 1-${to} of ${captions.length} planned) · elapsed ${elapsedSec()}s · ${etaText(batch)}`,
        percent: Math.round((to / captions.length) * 100),
      });
    });
    let rows = await runBatches();
    if(actualDevice==='webgpu'&&!rows.some(Boolean)){
      // WebGPU inference crashed/aborted before any usable row:
      // VectorForge would get nothing. Retry once on WASM q8.
      respond({progress:`${LOCAL_MODEL_NAME} WebGPU produced no plan (crash/abort); retrying on WASM so VectorForge still gets direction…`,percent:0});
      phase='reloading on WASM after WebGPU crash';
      generator = await pipeline('text-generation', LOCAL_MODEL_ID, {device:'wasm',dtype:'q8',progress_callback});
      actualDevice='wasm';sharedGenerator=generator;phase='directing scenes on WASM';
      rows = await runBatches();
    }
    respond({ text: JSON.stringify(rows), elapsedMs: Date.now() - started, device: actualDevice });
  } catch (error) {
    respond({ error: error instanceof Error ? error.message : String(error) });
  }finally{clearInterval(heartbeat);running=false;}
};
