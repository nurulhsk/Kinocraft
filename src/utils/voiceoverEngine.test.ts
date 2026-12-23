import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeVoiceoverToBlueprints,
  ATTACHED_STUDIO_VOICEOVER,
  buildScenesFromBlueprints,
  detectPausesAndBeats,
  extractAcousticFeatures,
  matchIconForText,
} from './voiceoverEngine';
import { getTotalDuration } from './timeline';

/**
 * Synthesizes a realistic multi-phrase speech PCM signal with known speech bursts,
 * dramatic breath pauses, and rhythmic vocal syllable beats for deterministic DSP testing.
 */
function synthesizeVoiceoverPcm(
  durationSec: number,
  sampleRate: number,
  speechWindows: Array<{ start: number; end: number; amp: number; beatHz?: number }>
): Float32Array {
  const totalSamples = Math.floor(durationSec * sampleRate);
  const pcm = new Float32Array(totalSamples);

  for (let i = 0; i < totalSamples; i++) {
    const t = i / sampleRate;
    // Tiny studio room noise floor
    let val = Math.sin(i * 0.37) * 0.004;

    for (const win of speechWindows) {
      if (t >= win.start && t <= win.end) {
        const localT = t - win.start;
        const beatRate = win.beatHz ?? 2.4;
        // Syllabic amplitude modulation + vocal formant harmonics
        const syllableEnv = 0.35 + 0.65 * Math.pow(Math.max(0, Math.sin(localT * Math.PI * beatRate)), 2);
        const formant =
          0.6 * Math.sin(2 * Math.PI * 195 * t) +
          0.3 * Math.sin(2 * Math.PI * 520 * t) +
          0.1 * Math.sin(2 * Math.PI * 1400 * t);
        val += formant * win.amp * syllableEnv;
      }
    }
    pcm[i] = Math.max(-1, Math.min(1, val));
  }
  return pcm;
}

test('extractAcousticFeatures and detectPausesAndBeats accurately find silence pauses and vocal beats', () => {
  const sr = 16000;
  // 14-second synthetic voiceover with 3 clear speech phrases separated by 500ms breath pauses
  const pcm = synthesizeVoiceoverPcm(14, sr, [
    { start: 0.2, end: 4.0, amp: 0.55, beatHz: 2.0 },
    { start: 4.55, end: 5.7, amp: 0.85, beatHz: 1.5 }, // Short loud punch word!
    { start: 6.25, end: 10.6, amp: 0.65, beatHz: 3.0 }, // Rapid rhythmic cadence
    { start: 11.2, end: 13.7, amp: 0.72, beatHz: 1.8 }, // Closing question
  ]);

  const profile = extractAcousticFeatures(pcm, sr);
  assert.equal(profile.waveform.length, 120);
  assert.ok(profile.durationSec >= 13.9 && profile.durationSec <= 14.1);
  assert.ok(profile.peakRms > profile.noiseFloor * 5);

  const { pauses, beats } = detectPausesAndBeats(profile, 240, 0.65);
  assert.ok(pauses.length >= 3, `Expected at least 3 pauses, detected ${pauses.length}`);
  assert.ok(beats.length >= 5, `Expected multiple vocal beats, detected ${beats.length}`);
});

test('analyzeVoiceoverToBlueprints scales scene count dynamically with audio structure and cut mode', () => {
  const sr = 16000;
  const pcm = synthesizeVoiceoverPcm(20, sr, [
    { start: 0.2, end: 3.9, amp: 0.55, beatHz: 2.0 },
    { start: 4.45, end: 5.5, amp: 0.88, beatHz: 1.5 },
    { start: 6.05, end: 10.8, amp: 0.65, beatHz: 3.2 },
    { start: 11.35, end: 16.5, amp: 0.6, beatHz: 2.2 },
    { start: 17.1, end: 19.7, amp: 0.78, beatHz: 1.8 },
  ]);
  const profile = extractAcousticFeatures(pcm, sr);

  const pauseResult = analyzeVoiceoverToBlueprints(profile, {
    cutMode: 'pauses',
    minPauseMs: 260,
    beatSensitivity: 0.6,
    visualStyle: 'editorial',
    transcript: ATTACHED_STUDIO_VOICEOVER.transcript,
  });

  const beatResult = analyzeVoiceoverToBlueprints(profile, {
    cutMode: 'beats',
    minPauseMs: 200,
    beatSensitivity: 0.85,
    visualStyle: 'kinetic',
    transcript: ATTACHED_STUDIO_VOICEOVER.transcript,
  });

  assert.ok(
    pauseResult.segments.length >= 4,
    `Pause mode should create >= 4 scenes, got ${pauseResult.segments.length}`
  );
  assert.ok(
    beatResult.segments.length >= pauseResult.segments.length,
    `Beat mode (${beatResult.segments.length}) should produce at least as many cuts as pause mode (${pauseResult.segments.length})`
  );

  // First scene is hook-opener and last scene is cliffhanger-cta
  assert.equal(pauseResult.segments[0].archetype, 'hook-opener');
  assert.equal(
    pauseResult.segments[pauseResult.segments.length - 1].archetype,
    'cliffhanger-cta'
  );

  // Manual cut injection adds an extra scene
  const withManual = analyzeVoiceoverToBlueprints(profile, {
    cutMode: 'pauses',
    minPauseMs: 260,
    beatSensitivity: 0.6,
    visualStyle: 'editorial',
    manualCutsSec: [14.0],
  });
  assert.ok(withManual.cutTimesSec.includes(14));
});

test('buildScenesFromBlueprints produces valid editable scenes synced to total audio duration', () => {
  const sr = 16000;
  const pcm = synthesizeVoiceoverPcm(15, sr, [
    { start: 0.2, end: 4.0, amp: 0.6, beatHz: 2.0 },
    { start: 4.5, end: 5.6, amp: 0.9, beatHz: 1.4 },
    { start: 6.1, end: 11.2, amp: 0.7, beatHz: 3.1 },
    { start: 11.8, end: 14.7, amp: 0.8, beatHz: 2.0 },
  ]);
  const profile = extractAcousticFeatures(pcm, sr);
  const analysis = analyzeVoiceoverToBlueprints(profile, {
    cutMode: 'hybrid',
    minPauseMs: 240,
    beatSensitivity: 0.65,
    visualStyle: 'documentary',
    transcript: ATTACHED_STUDIO_VOICEOVER.transcript,
  });

  const scenes = buildScenesFromBlueprints(analysis.segments, 'documentary');
  assert.equal(scenes.length, analysis.segments.length);

  const totalDur = getTotalDuration(scenes);
  assert.ok(
    Math.abs(totalDur - profile.durationSec) < 0.35,
    `Scene total duration (${totalDur}s) should match voiceover (${profile.durationSec}s)`
  );

  for (const scene of scenes) {
    assert.ok(scene.elements.length >= 2, 'Each generated scene should have multiple visual layers');
    for (const el of scene.elements) {
      assert.ok(el.x >= 0 && el.x + el.width <= 100.1, `Invalid X bounds on ${el.label}`);
      assert.ok(el.y >= 0 && el.y + el.height <= 100.1, `Invalid Y bounds on ${el.label}`);
      assert.ok(el.delay >= 0 && el.delay <= scene.duration, `Invalid beat delay on ${el.label}`);
    }
  }
});

test('matchIconForText maps semantic voiceover concepts to real Lucide icon names', () => {
  assert.equal(matchIconForText('show a few mountains in the background', 'editorial-story', 0), 'Mountain');
  assert.equal(matchIconForText('Clean energy for everyone', 'rapid-cadence', 1), 'Zap');
  assert.equal(matchIconForText('But I have a question. Clean where?', 'cliffhanger-cta', 2), 'HelpCircle');
  assert.equal(matchIconForText('guardian of nature', 'editorial-story', 3), 'Leaf');
});

test('PulseCut avoids repeating scene layouts back-to-back and generates distinct storyboards for different uploaded voiceovers', () => {
  const sr = 16000;
  // Voiceover A: 18s product pitch with brisk cadence
  const pcmA = synthesizeVoiceoverPcm(18, sr, [
    { start: 0.2, end: 3.1, amp: 0.62, beatHz: 2.3 },
    { start: 3.6, end: 6.4, amp: 0.78, beatHz: 2.8 },
    { start: 6.95, end: 9.8, amp: 0.54, beatHz: 1.9 },
    { start: 10.35, end: 13.6, amp: 0.85, beatHz: 3.1 },
    { start: 14.1, end: 17.6, amp: 0.7, beatHz: 2.0 },
  ]);

  // Voiceover B: 21s podcast story with different rhythm and loudness contour
  const pcmB = synthesizeVoiceoverPcm(21, sr, [
    { start: 0.3, end: 3.9, amp: 0.48, beatHz: 1.6 },
    { start: 4.5, end: 6.0, amp: 0.92, beatHz: 1.4 },
    { start: 6.6, end: 10.7, amp: 0.66, beatHz: 2.9 },
    { start: 11.2, end: 15.8, amp: 0.58, beatHz: 2.2 },
    { start: 16.4, end: 20.5, amp: 0.82, beatHz: 1.7 },
  ]);

  const profileA = extractAcousticFeatures(pcmA, sr);
  const profileB = extractAcousticFeatures(pcmB, sr);

  const analysisA = analyzeVoiceoverToBlueprints(profileA, {
    cutMode: 'hybrid',
    minPauseMs: 240,
    beatSensitivity: 0.65,
    visualStyle: 'editorial',
    audioName: 'Fintech Launch Demo',
  });

  const analysisB = analyzeVoiceoverToBlueprints(profileB, {
    cutMode: 'hybrid',
    minPauseMs: 240,
    beatSensitivity: 0.65,
    visualStyle: 'editorial',
    audioName: 'Creator Growth Story',
  });

  const layoutsA = analysisA.segments.map((s) => s.layoutId);
  const layoutsB = analysisB.segments.map((s) => s.layoutId);

  // No two consecutive scenes share the same layout
  for (let i = 1; i < layoutsA.length; i++) {
    assert.notEqual(
      layoutsA[i],
      layoutsA[i - 1],
      `Consecutive scenes ${i - 1} and ${i} in VO A should not repeat layout ${layoutsA[i]}`
    );
  }
  for (let i = 1; i < layoutsB.length; i++) {
    assert.notEqual(
      layoutsB[i],
      layoutsB[i - 1],
      `Consecutive scenes ${i - 1} and ${i} in VO B should not repeat layout ${layoutsB[i]}`
    );
  }

  // Rich variety within a single voiceover
  assert.ok(
    new Set(layoutsA).size >= Math.min(4, layoutsA.length),
    `Expected >= 4 distinct layouts in VO A, got ${new Set(layoutsA).size}`
  );

  // Two distinct uploaded voiceovers produce distinct layout sequences and acoustic seeds
  assert.notEqual(analysisA.acousticSeed, analysisB.acousticSeed);
  assert.notDeepEqual(layoutsA, layoutsB);

  // Remixing variationSeed produces a fresh layout sequence and valid editable scenes
  const remixedA = analyzeVoiceoverToBlueprints(profileA, {
    cutMode: 'hybrid',
    minPauseMs: 240,
    beatSensitivity: 0.65,
    visualStyle: 'editorial',
    audioName: 'Fintech Launch Demo',
    variationSeed: 1,
  });
  assert.notDeepEqual(
    layoutsA,
    remixedA.segments.map((s) => s.layoutId),
    'Remix Layouts (variationSeed) should produce a distinct layout sequence'
  );

  const builtScenes = buildScenesFromBlueprints(remixedA.segments, 'editorial', 1);
  assert.equal(builtScenes.length, remixedA.segments.length);
  for (const scene of builtScenes) {
    assert.ok(scene.elements.length >= 3, 'Each scene should contain rich editable layers');
    for (const el of scene.elements) {
      assert.ok(el.x >= 0 && el.x + el.width <= 100.1, `X out of bounds on ${el.label}`);
      assert.ok(el.y >= 0 && el.y + el.height <= 100.1, `Y out of bounds on ${el.label}`);
    }
  }
});

test('short and fractional narration remains exact across manual and sentence cuts',()=>{
 const sr=16000;
 for(const profile of [extractAcousticFeatures(synthesizeVoiceoverPcm(.317,sr,[{start:0,end:.317,amp:.5}]),sr),
   extractAcousticFeatures(synthesizeVoiceoverPcm(6.187,sr,[{start:0,end:6.187,amp:.5}]),sr)]){
   const analysis=analyzeVoiceoverToBlueprints(profile,{
    cutMode:'pauses',minPauseMs:260,beatSensitivity:.6,visualStyle:'editorial',
    transcript:'A. '+('A very long sentence '.repeat(30))+ 'End.',
    ...(profile.durationSec>2?{manualCutsSec:[1.23,1.23,4.01]}:{})
   });
   assert.ok(analysis.segments.length>0);
   assert.ok(analysis.segments.every(s=>s.durationSec>0));
   assert.ok(Math.abs(analysis.segments.reduce((n,s)=>n+s.durationSec,0)-profile.durationSec)<1e-9);
   assert.equal(analysis.segments.at(-1)?.endSec,profile.durationSec);
   assert.ok(Math.abs(getTotalDuration(analysis.segments.map(seg=>({duration:seg.durationSec})) as Parameters<typeof getTotalDuration>[0])-profile.durationSec)<1e-9);
 }
});
