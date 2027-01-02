import {tinyAsrPackFor, tinyAsrWordsToCues, speechGapsWithoutWords, mergeRecoveredWords, type TinyAsrWord} from './tinyasrCues';
import {cleanCues, splitCuesForSrt} from './captionCueText';

/** TinyASR transcription worker (replaces the Whisper worker; same
 *  message contract: {audio 16kHz mono, language, duration, words}
 *  in, {progress} / {cues} / {error} out, same SubtitleCue[] shape).
 *  Wasm + the one chosen language pack + Silero VAD are self-hosted
 *  under /tinyasr/ and cached after first download. Audio never
 *  leaves the device. Licence: public/tinyasr/NOTICE.txt. */

const CACHE_NAME = 'kinocraft-tinyasr-v1';
const post = (msg: unknown) => (self as unknown as Worker).postMessage(msg);

async function fetchCached(path: string): Promise<ArrayBuffer> {
  const url = new URL(path, self.location.origin).href;
  let cache: Cache | null = null;
  try { cache = await caches.open(CACHE_NAME); } catch { /* private mode */ }
  if (cache) {
    const hit = await cache.match(url);
    if (hit) return hit.arrayBuffer();
  }
  const res = await fetch(url);
  if (!res.ok) throw Error(`TinyASR model download failed (${res.status}): ${path}`);
  const total = Number(res.headers.get('content-length')) || 0;
  let buf: ArrayBuffer;
  if (res.body && total) {
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let got = 0, lastPct = -1;
    for (;;) {
      const {done, value} = await reader.read();
      if (done) break;
      chunks.push(value); got += value.length;
      const pct = Math.floor(got / total * 100);
      if (pct !== lastPct) { lastPct = pct; post({progress: {stage: 'download', done: got, total}}); }
    }
    buf = await new Blob(chunks as BlobPart[]).arrayBuffer();
  } else {
    buf = await res.arrayBuffer();
  }
  if (cache) { try { await cache.put(url, new Response(buf.slice(0))); } catch { /* quota */ } }
  return buf;
}

async function gunzip(buf: ArrayBuffer): Promise<Uint8Array> {
  const head = new Uint8Array(buf, 0, Math.min(2, buf.byteLength));
  if (head[0] !== 0x1f || head[1] !== 0x8b) return new Uint8Array(buf);
  if (typeof DecompressionStream === 'undefined') throw Error('This browser cannot unpack the TinyASR model. Try a current Chrome/Edge/Firefox.');
  const out = await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  return new Uint8Array(out);
}

type Exports = Record<string, any>;

async function loadEngine(packFile: string): Promise<{x: Exports; modelsPtr: number}> {
  post({progress: {stage: 'download'}});
  let x: Exports | null = null, lastErr: unknown = null;
  for (const wasm of ['tinyasr-relaxed.wasm', 'tinyasr.wasm']) {
    try {
      const bytes = await fetchCached(`/tinyasr/wasm/${wasm}`);
      const {instance} = await WebAssembly.instantiate(bytes, {env: {now: () => performance.now() / 1000}});
      x = instance.exports as Exports;
      break;
    } catch (e) { lastErr = e; }
  }
  if (!x) throw Error(`TinyASR runtime could not load: ${lastErr instanceof Error ? lastErr.message : String(lastErr)}`);
  for (const name of ['memory', 'tinyasr_alloc', 'tinyasr_dealloc', 'tinyasr_load', 'tinyasr_file_new', 'tinyasr_file_push', 'tinyasr_file_next', 'tinyasr_file_finish', 'tinyasr_file_free']) {
    if (!(name in x)) throw Error(`TinyASR runtime is missing ${name}.`);
  }
  const [packGz, vadGz] = await Promise.all([
    fetchCached(`/tinyasr/models/${packFile}`),
    fetchCached('/tinyasr/models/silero_vad.onnx.gz'),
  ]);
  post({progress: {stage: 'prepare'}});
  const [pack, vad] = await Promise.all([gunzip(packGz), gunzip(vadGz)]);
  const mem = () => new Uint8Array(x!.memory.buffer);
  const put = (u8: Uint8Array) => { const p = x!.tinyasr_alloc(u8.length); mem().set(u8, p); return [p, u8.length] as const; };
  const a = put(pack), v = put(vad), err = x.tinyasr_alloc(512);
  const modelsPtr = x.tinyasr_load(a[0], a[1], v[0], v[1], err, 512);
  const errText = modelsPtr ? '' : readCString(x, err);
  x.tinyasr_dealloc(a[0], a[1]); x.tinyasr_dealloc(v[0], v[1]); x.tinyasr_dealloc(err, 512);
  if (!modelsPtr) throw Error(`TinyASR model failed to load: ${errText || 'unknown error'}`);
  return {x, modelsPtr};
}

function readCString(x: Exports, ptr: number): string {
  if (!ptr) return '';
  const bytes = new Uint8Array(x.memory.buffer);
  let end = ptr;
  while (bytes[end]) end++;
  return new TextDecoder().decode(bytes.subarray(ptr, end));
}

/** Run one span of 16 kHz mono audio; word times offset by offsetSec. */
function recognize(x: Exports, modelsPtr: number, language: string, audio: Float32Array, offsetSec: number, onChunk?: (done: number, total: number) => void): TinyAsrWord[] {
  const mem = () => new Uint8Array(x.memory.buffer);
  const langBytes = new TextEncoder().encode(language + '\0');
  const langPtr = x.tinyasr_alloc(langBytes.length);
  mem().set(langBytes, langPtr);
  const err = x.tinyasr_alloc(512);
  const file = x.tinyasr_file_new(modelsPtr, langPtr, 0, err, 512);
  const errText = file ? '' : readCString(x, err);
  x.tinyasr_dealloc(langPtr, langBytes.length); x.tinyasr_dealloc(err, 512);
  if (!file) throw Error(`TinyASR could not start: ${errText || 'unknown error'}`);
  const words: TinyAsrWord[] = [];
  const drain = () => {
    for (;;) {
      const ptr = x.tinyasr_file_next(file);
      if (!ptr) break;
      const json = readCString(x, ptr);
      if (!json) break;
      for (const w of JSON.parse(json)) {
        if (w?.text && Number.isFinite(w.start) && Number.isFinite(w.end)) {
          words.push({text: String(w.text), start: w.start + offsetSec, end: w.end + offsetSec, join: !!w.join});
        }
      }
    }
  };
  try {
    const CHUNK = 16000;
    const total = Math.max(1, Math.ceil(audio.length / CHUNK));
    const bufPtr = x.tinyasr_alloc(CHUNK * 4);
    try {
      let done = 0;
      for (let off = 0; off < audio.length; off += CHUNK) {
        const slice = audio.subarray(off, Math.min(off + CHUNK, audio.length));
        new Float32Array(x.memory.buffer, bufPtr, CHUNK).set(slice);
        x.tinyasr_file_push(file, bufPtr, slice.length);
        drain();
        onChunk?.(++done, total);
      }
    } finally { x.tinyasr_dealloc(bufPtr, CHUNK * 4); }
    x.tinyasr_file_finish(file);
    drain();
  } finally {
    x.tinyasr_file_free(file);
  }
  return words;
}

self.onmessage = async ({data}) => {
  try {
    const language = String(data.language || '').toLowerCase();
    const packFile = tinyAsrPackFor(language);
    if (!packFile) {
      throw Error('TinyASR needs the spoken language chosen: English, Hindi, Bengali or Urdu. Auto/other languages are not supported — pick the language and transcribe again.');
    }
    const audio: Float32Array = data.audio;
    const {x, modelsPtr} = await loadEngine(packFile);
    try {
      post({progress: {stage: 'recognize'}});
      let lastPct = -1;
      let words = recognize(x, modelsPtr, language, audio, 0, (done, total) => {
        const pct = Math.floor(done / total * 100);
        if (pct !== lastPct) { lastPct = pct; post({progress: {stage: 'recognize', done, total}}); }
      });
      // Dropped-segment guard (seen in Bengali testing): speech spans
      // with no words are re-run on their own and merged back at their
      // true times; existing words/timings are never moved.
      for (const [gapStart, gapEnd] of speechGapsWithoutWords(audio, words, data.duration)) {
        const from = Math.max(0, Math.floor((gapStart - 0.3) * 16000));
        const to = Math.min(audio.length, Math.ceil((gapEnd + 0.3) * 16000));
        const recovered = recognize(x, modelsPtr, language, audio.subarray(from, to), from / 16000)
          .filter(w => w.start >= gapStart - 0.35 && w.end <= gapEnd + 0.35);
        words = mergeRecoveredWords(words, recovered);
      }
      post({progress: {stage: 'finalize'}});
      const cues = splitCuesForSrt(cleanCues(tinyAsrWordsToCues(words, data.duration, data.words), language));
      if (!cues.length) throw Error('No timestamped speech recognized. Try another language or clearer audio.');
      post({cues});
    } finally {
      try { x.tinyasr_free?.(modelsPtr); } catch { /* ignore */ }
    }
  } catch (error) {
    post({error: error instanceof Error ? error.message : String(error)});
  }
};
