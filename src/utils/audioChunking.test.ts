import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSceneDirectionBatches,
  encodeDownsampledMonoWav,
  sliceMonoPcmIntoWavChunks,
  sliceTranscriptForWindow,
} from './audioChunking';

test('encodeDownsampledMonoWav produces a valid compact RIFF WAVE header and downsampled PCM payload', () => {
  // 2 seconds at 48kHz -> downsampled to 12kHz = 24,000 samples = 48,000 bytes + 44 header
  const samples = new Float32Array(48000 * 2);
  for (let i = 0; i < samples.length; i++) {
    samples[i] = Math.sin((2 * Math.PI * 440 * i) / 48000) * 0.5;
  }

  const wav = encodeDownsampledMonoWav(samples, 48000, 12000);
  const view = new DataView(wav.buffer, wav.byteOffset, wav.byteLength);

  // Check RIFF / WAVE magic bytes
  assert.equal(String.fromCharCode(wav[0], wav[1], wav[2], wav[3]), 'RIFF');
  assert.equal(String.fromCharCode(wav[8], wav[9], wav[10], wav[11]), 'WAVE');
  assert.equal(view.getUint16(22, true), 1); // mono
  assert.equal(view.getUint32(24, true), 12000); // 12kHz sample rate
  assert.equal(view.getUint16(34, true), 16); // 16-bit
  assert.equal(wav.byteLength, 44 + 24000 * 2);
});

test('sliceMonoPcmIntoWavChunks cleanly slices a 5-minute voiceover into compact chunks under 2MB each', () => {
  // Simulate 5 minutes (300 seconds) at 16kHz
  const sr = 16000;
  const totalSec = 300;
  const samples = new Float32Array(sr * totalSec);
  const chunks = sliceMonoPcmIntoWavChunks(samples, sr, 55, 12000);

  assert.equal(chunks.length, 6); // ceil(300 / 55) = 6 chunks
  assert.equal(chunks[0].startSec, 0);
  assert.equal(chunks[chunks.length - 1].endSec, 300);

  for (const ch of chunks) {
    assert.ok(
      ch.wavBytes.byteLength < 1_500_000,
      `Expected chunk ${ch.index} < 1.5MB, got ${ch.wavBytes.byteLength}`
    );
  }
});

test('buildSceneDirectionBatches splits a 64-scene long video into batches with full transcript coverage', () => {
  const segments = Array.from({ length: 64 }, (_, i) => ({
    index: i,
    startSec: i * 5,
    endSec: (i + 1) * 5,
    durationSec: 5,
  }));
  const words = Array.from({ length: 320 }, (_, i) => `word${i + 1}`);
  const fullTranscript = words.join(' ');

  const batches = buildSceneDirectionBatches(segments, fullTranscript, 320, 16);
  assert.equal(batches.length, 4);
  assert.equal(batches[0].startIndex, 0);
  assert.equal(batches[0].segments.length, 16);
  assert.equal(batches[3].startIndex, 48);
  assert.equal(batches[3].segments.length, 16);
  assert.ok(batches[0].transcriptSlice.includes('word1'));
  assert.ok(batches[3].transcriptSlice.includes('word320'));
});

test('sliceTranscriptForWindow handles empty and full-range windows safely', () => {
  assert.equal(sliceTranscriptForWindow('', 0, 10, 10), '');
  assert.equal(
    sliceTranscriptForWindow('Hello world from KinoCraft studio', 0, 10, 10),
    'Hello world from KinoCraft studio'
  );
});

test('two-shot batches stay small for original composition generation',()=>{const segments=Array.from({length:5},(_,i)=>({startSec:i,endSec:i+1}));assert.deepEqual(buildSceneDirectionBatches(segments,'Narration',5,2).map(b=>b.segments.length),[2,2,1]);});
