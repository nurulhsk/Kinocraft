/**
 * Audio Downsampling, Chunking & Scene Batching Utilities for Long Videos
 *
 * Ensures voiceovers of ANY length (15 seconds, 10 minutes, or 2+ hours) never
 * trigger HTTP 413 payload limits by downsampling speech audio to lightweight
 * 12kHz mono 16-bit WAV chunks (~1.4 MB per 60s) and directing scenes in
 * continuity-preserving batches of up to 16 scenes per request.
 */

export interface AudioTranscriptionChunk {
  index: number;
  totalChunks: number;
  startSec: number;
  endSec: number;
  sampleRate: number;
  wavBytes: Uint8Array;
}

export interface SceneDirectionBatch<T> {
  batchIndex: number;
  totalBatches: number;
  startIndex: number;
  segments: T[];
  transcriptSlice: string;
}

/**
 * Downsamples mono Float32 PCM samples from `sourceSampleRate` to `targetSampleRate`
 * using box-averaged decimation to avoid aliasing, and encodes a standard 44-byte RIFF WAV.
 */
export function encodeDownsampledMonoWav(
  samples: Float32Array,
  sourceSampleRate: number,
  targetSampleRate = 12000
): Uint8Array {
  const safeSourceRate = Math.max(8000, Math.round(sourceSampleRate || 44100));
  const safeTargetRate = Math.max(8000, Math.min(safeSourceRate, Math.round(targetSampleRate)));
  const ratio = safeSourceRate / safeTargetRate;
  const outLength = Math.max(1, Math.floor(samples.length / ratio));

  const dataByteLength = outLength * 2;
  const buffer = new ArrayBuffer(44 + dataByteLength);
  const view = new DataView(buffer);

  // RIFF header
  writeAscii(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataByteLength, true);
  writeAscii(view, 8, 'WAVE');
  writeAscii(view, 12, 'fmt ');
  view.setUint32(16, 16, true); // PCM format chunk size
  view.setUint16(20, 1, true); // Linear PCM
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, safeTargetRate, true);
  view.setUint32(28, safeTargetRate * 2, true); // Byte rate
  view.setUint16(32, 2, true); // Block align
  view.setUint16(34, 16, true); // Bits per sample
  writeAscii(view, 36, 'data');
  view.setUint32(40, dataByteLength, true);

  let writeOffset = 44;
  for (let i = 0; i < outLength; i++) {
    const startIdx = Math.floor(i * ratio);
    const endIdx = Math.min(samples.length, Math.max(startIdx + 1, Math.floor((i + 1) * ratio)));
    let sum = 0;
    for (let j = startIdx; j < endIdx; j++) {
      sum += samples[j];
    }
    const avg = sum / (endIdx - startIdx);
    const clamped = Math.max(-1, Math.min(1, avg));
    const int16 = clamped < 0 ? Math.round(clamped * 0x8000) : Math.round(clamped * 0x7fff);
    view.setInt16(writeOffset, int16, true);
    writeOffset += 2;
  }

  return new Uint8Array(buffer);
}

function writeAscii(view: DataView, offset: number, str: string): void {
  for (let i = 0; i < str.length; i++) {
    view.setUint8(offset + i, str.charCodeAt(i));
  }
}

/**
 * Splits arbitrarily long mono PCM audio into compact 12kHz mono WAV chunks (~1.3 MB each)
 * so transcription works smoothly for 10-second clips AND 2-hour podcasts without HTTP 413.
 */
export function sliceMonoPcmIntoWavChunks(
  samples: Float32Array,
  sourceSampleRate: number,
  chunkDurationSec = 55,
  targetSampleRate = 12000
): AudioTranscriptionChunk[] {
  const safeRate = Math.max(8000, Math.round(sourceSampleRate || 44100));
  const safeChunkSec = Math.max(10, Math.min(90, chunkDurationSec));
  const totalSec = samples.length / safeRate;
  if (samples.length === 0) return [];

  const samplesPerChunk = Math.max(safeRate, Math.round(safeChunkSec * safeRate));
  const totalChunks = Math.max(1, Math.ceil(samples.length / samplesPerChunk));
  const chunks: AudioTranscriptionChunk[] = [];

  for (let idx = 0; idx < totalChunks; idx++) {
    const startSample = idx * samplesPerChunk;
    const endSample = Math.min(samples.length, startSample + samplesPerChunk);
    const slice = samples.subarray(startSample, endSample);
    const wavBytes = encodeDownsampledMonoWav(slice, safeRate, targetSampleRate);
    chunks.push({
      index: idx,
      totalChunks,
      startSec: Number((startSample / safeRate).toFixed(2)),
      endSec: Number(Math.min(totalSec, endSample / safeRate).toFixed(2)),
      sampleRate: Math.min(safeRate, targetSampleRate),
      wavBytes,
    });
  }

  return chunks;
}

export function uint8ArrayToBase64(bytes: Uint8Array): string {
  let binary = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    binary += String.fromCharCode(...bytes.subarray(i, i + step));
  }
  return btoa(binary);
}

/**
 * Proportions a full spoken transcript to a batch's time window [batchStartSec, batchEndSec],
 * respecting sentence / word boundaries cleanly so batched Gemini calls cover 100% of the script.
 */
export function sliceTranscriptForWindow(
  fullTranscript: string,
  batchStartSec: number,
  batchEndSec: number,
  totalDurationSec: number
): string {
  const words = fullTranscript.replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  if (words.length === 0) return '';
  if (totalDurationSec <= 0 || (batchStartSec <= 0.05 && batchEndSec >= totalDurationSec - 0.05)) {
    return words.join(' ');
  }

  const startRatio = Math.max(0, Math.min(1, batchStartSec / totalDurationSec));
  const endRatio = Math.max(startRatio, Math.min(1, batchEndSec / totalDurationSec));

  const startIdx = Math.floor(startRatio * words.length);
  const endIdx = Math.max(startIdx + 1, Math.ceil(endRatio * words.length));
  return words.slice(startIdx, Math.min(words.length, endIdx)).join(' ');
}

/**
 * Splits any length timeline of segments into batches of `batchSize` scenes (default 16)
 * with proportionally aligned transcript slices so 100+ scene long videos direct reliably.
 */
export function buildSceneDirectionBatches<
  T extends { startSec: number; endSec: number }
>(
  segments: readonly T[],
  fullTranscript: string,
  totalDurationSec: number,
  batchSize = 16
): SceneDirectionBatch<T>[] {
  if (segments.length === 0) return [];
  const safeBatchSize = Math.max(1, Math.min(20, Math.floor(batchSize)));
  const totalBatches = Math.ceil(segments.length / safeBatchSize);
  const batches: SceneDirectionBatch<T>[] = [];

  for (let b = 0; b < totalBatches; b++) {
    const startIndex = b * safeBatchSize;
    const batchSegs = segments.slice(startIndex, startIndex + safeBatchSize);
    const batchStartSec = batchSegs[0].startSec;
    const batchEndSec = batchSegs[batchSegs.length - 1].endSec;
    batches.push({
      batchIndex: b,
      totalBatches,
      startIndex,
      segments: batchSegs,
      transcriptSlice: sliceTranscriptForWindow(
        fullTranscript,
        batchStartSec,
        batchEndSec,
        totalDurationSec
      ),
    });
  }

  return batches;
}
