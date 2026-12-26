import { allocateOwnedOpfsExport } from './opfsExportOwnership';
import {assertMemoryExportFits,BoundedExportBuffer,submitInterleavedExport} from './exportMuxBudget';
import type { AspectRatio, VideoProject } from '../types/studio';
import { getCanvasDimensions, getTotalDuration } from './timeline';
import { drawProjectFrame, preloadImages, prewarmExportCaches, prepareSlotVideoFrames, releaseSlotVideos } from './videoExporter';
import { hasOfflineAudio, streamOfflineAudio } from './offlineExportAudio';
import { requireLayerFonts } from './layerFonts';
import { requireCaptionFont } from './captionFonts';

/*
 * Frame-exact 60fps browser export (owner 2026-12-24: rendering must be
 * 60fps by default, no jitter/stutter; preview may be a little less).
 *
 * The realtime MediaRecorder path timestamps frames by wall clock, so on a
 * loaded low-end machine frames bunch up and the file is not truly 60fps
 * even when every frame index is drawn. This path encodes with WebCodecs
 * (via mediabunny, lazy-loaded only for export): every frame is submitted
 * with its own 1/60s timestamp and duration, so the output is frame-exact
 * 60fps no matter how long each draw takes — a slow machine just renders
 * longer, it never stutters the file. Audio is rendered offline to PCM
 * (same mix as the server offline export) and encoded alongside.
 */

export const RENDER_FPS = 60;

/*
 * Long-export memory (owner machine: 8GB RAM): a 20-minute 60fps
 * render at ~8-16 Mbps is 1.2-2.4GB. Holding that in a
 * BufferTarget ArrayBuffer plus the Blob copy can OOM the tab.
 * Stream to OPFS (origin-private disk file) instead: mediabunny's
 * StreamTarget writes {type:'write',data,position} chunks, which
 * is exactly FileSystemWritableFileStream's chunk shape, and
 * backpressure propagates to the encoders. The finished File is
 * disk-backed, so the download Blob costs no RAM. Small fallback
 * exports use a hard-capped paged memory sink, not BufferTarget.
 */
export function estimateExportBytes(durationSec: number, bitrate: number): number {
  return Math.ceil(durationSec * (bitrate + 160_000) / 8 * 1.05);
}

interface StreamSink {
  target: InstanceType<typeof import('mediabunny').StreamTarget>;
  finish: (mimeType: string) => Promise<Blob>;
  abort: () => Promise<void>;
}

async function openOpfsSink(
  mb: typeof import('mediabunny'),
  extension: string,
  estimatedBytes: number,
): Promise<StreamSink | null> {
  let owned: Awaited<ReturnType<typeof allocateOwnedOpfsExport>> | undefined;
  let writable: FileSystemWritableFileStream | undefined;
  try {
    const storage = navigator.storage as StorageManager & {
      getDirectory?: () => Promise<FileSystemDirectoryHandle>;
    };
    if (!storage?.getDirectory) return null;
    const estimate = await storage.estimate().catch(() => null);
    if (estimate?.quota != null && estimate.usage != null
      && estimate.quota - estimate.usage < estimatedBytes) return null;
    const root = await storage.getDirectory();
    const dir = await root.getDirectoryHandle('kinocraft-exports', { create: true });
    // A previous result may still be a live disk-backed download in
    // this or another tab. Allocate only our own independent file.
    const allocation = await allocateOwnedOpfsExport(dir, extension);
    owned = allocation;
    const stream = await allocation.handle.createWritable();
    writable = stream;
    return {
      target: new mb.StreamTarget(
        stream as unknown as WritableStream<{ type: 'write'; data: Uint8Array<ArrayBuffer>; position: number }>,
        { chunked: true, chunkSize: 8 * 1024 * 1024 },
      ),
      finish: allocation.finish,
      abort: async () => {
        await stream.abort().catch(() => {});
        await allocation.discardFailed();
      },
    };
  } catch {
    await writable?.abort().catch(() => {});
    await owned?.discardFailed();
    return null;
  }
}

function openBoundedMemorySink(mb:typeof import('mediabunny'),estimatedBytes:number):StreamSink{
  assertMemoryExportFits(estimatedBytes);
  const memory=new BoundedExportBuffer();
  const stream=new WritableStream<{type:'write';data:Uint8Array<ArrayBuffer>;position:number}>({
    write(chunk){memory.write(chunk.data,chunk.position);},
    abort(){memory.discard();}
  });
  return {target:new mb.StreamTarget(stream,{chunked:true,chunkSize:4*1024*1024}),
    finish:async mimeType=>memory.finish(mimeType),abort:async()=>memory.discard()};
}

export function renderFrameCount(durationSec: number, fps: number = RENDER_FPS): number {
  return Math.max(1, Math.ceil(durationSec * fps - 1e-8));
}

export async function renderProjectFrameExact(
  project: VideoProject,
  options: {
    aspectRatio: AspectRatio;
    resolution: '720p' | '1080p';
    signal?: AbortSignal;
    onProgress: (percent: number) => void;
  }
): Promise<{ blob: Blob; mimeType: string; extension: string }> {
  const { width, height } = getCanvasDimensions(options.aspectRatio, options.resolution);
  const totalSec = getTotalDuration(project.scenes);
  if (!Number.isFinite(totalSec) || totalSec <= 0) throw new Error('Project is empty');
  const signal = options.signal;
  signal?.throwIfAborted();

  const mb = await import('mediabunny');
  const withAudio = hasOfflineAudio(project);
  const bitrate = Math.round(Math.min(16_000_000, Math.max(6_000_000, width * height * RENDER_FPS * 0.1)));

  // Prefer MP4 (H.264 + AAC) for shareability; fall back to WebM
  // (VP9/VP8 + Opus), which Chrome encodes natively everywhere.
  type Plan = { format: 'mp4' | 'webm'; video: 'avc' | 'vp9' | 'vp8'; audio: 'aac' | 'opus' };
  const plans: Plan[] = [
    { format: 'mp4', video: 'avc', audio: 'aac' },
    { format: 'webm', video: 'vp9', audio: 'opus' },
    { format: 'webm', video: 'vp8', audio: 'opus' },
  ];
  let plan: Plan | undefined;
  for (const candidate of plans) {
    const videoOk = await mb.canEncodeVideo(candidate.video, { width, height, bitrate });
    const audioOk = !withAudio || await mb.canEncodeAudio(candidate.audio, { numberOfChannels: 2, sampleRate: 48000, bitrate: 160_000 });
    if (videoOk && audioOk) { plan = candidate; break; }
  }
  if (!plan) {
    throw new Error('Frame-exact 60fps export is not supported in this browser (no WebCodecs encoder). Use Chrome, or choose Browser WebM.');
  }

  const imageCache = await preloadImages(project, signal);
  await requireLayerFonts(project);
  if (project.showCaptions && !project.captionStyle?.lyricMotion) await requireCaptionFont(project.captionStyle?.fontFamily);
  await document.fonts.ready;
  signal?.throwIfAborted();
  prewarmExportCaches(project, width, height, imageCache);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');

  const estimatedBytes=estimateExportBytes(totalSec,bitrate);
  const sink=(await openOpfsSink(mb,plan.format,estimatedBytes))??openBoundedMemorySink(mb,estimatedBytes);
  // Regular MP4 uses disk-style metadata finalization, never in-memory fast-start.
  const output = new mb.Output({
    format: plan.format === 'mp4' ? new mb.Mp4OutputFormat({fastStart:false}) : new mb.WebMOutputFormat(),
    target: sink.target,
  });
  const videoSource = new mb.CanvasSource(canvas, {
    codec: plan.video,
    bitrate,
    keyFrameInterval: 2,
  });
  output.addVideoTrack(videoSource, { frameRate: RENDER_FPS });
  const audioSource = withAudio
    ? new mb.AudioBufferSource({ codec: plan.audio, bitrate: 160_000 })
    : undefined;
  if (audioSource) output.addAudioTrack(audioSource);

  const frames = renderFrameCount(totalSec);
  try {
    await output.start();
    const pcmCtx=audioSource?new OfflineAudioContext(2,1,48000):undefined;
    await submitInterleavedExport({
      frames,fps:RENDER_FPS,sampleRate:48000,signal,
      ...(audioSource&&pcmCtx?{
        streamPcm:write=>streamOfflineAudio(project,frames/RENDER_FPS,write,signal),
        writeAudio:async(_offset,bytes)=>{
          const samples=bytes.length/4;
          const buffer=pcmCtx.createBuffer(2,samples,48000);
          const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
          const left=buffer.getChannelData(0),right=buffer.getChannelData(1);
          for(let i=0;i<samples;i++){
            left[i]=view.getInt16(i*4,true)/32768;right[i]=view.getInt16(i*4+2,true)/32768;
          }
          await audioSource.add(buffer);
        }
      }:{}),
      writeFrame:async i=>{
        await prepareSlotVideoFrames(project,i/RENDER_FPS,imageCache,signal);
        drawProjectFrame(ctx,project,i/RENDER_FPS,width,height,imageCache);
        await videoSource.add(i/RENDER_FPS,1/RENDER_FPS);
        if(i%30===29||i===frames-1){
          options.onProgress(10+Math.floor(((i+1)/frames)*88));
          await new Promise(resolve=>setTimeout(resolve,0));
        }
      }
    });
    signal?.throwIfAborted();
    await output.finalize();
    releaseSlotVideos(imageCache);
  } catch (error) {
    releaseSlotVideos(imageCache);
    await output.cancel().catch(() => {});
    await sink?.abort().catch(() => {});
    throw error;
  }
  const mimeType = plan.format === 'mp4' ? 'video/mp4' : 'video/webm';
  try {
    const blob=await sink.finish(mimeType);
    if (!blob || blob.size === 0) throw new Error('Frame-exact export produced no data');
    options.onProgress(100);
    return { blob, mimeType, extension: plan.format };
  } catch(error) {
    await sink?.abort().catch(() => {});
    throw error;
  }
}
