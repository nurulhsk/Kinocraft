import assert from 'node:assert/strict';
import test from 'node:test';
import type { Scene, VoiceoverTrackMeta } from '../types/studio';
import {
  applyVoxScoreProfile,
  computeVoxScoreReactionAtTime,
  computeVoxScoreTimelineCurve,
  createDefaultBackgroundMusicConfig,
  extractVoiceEnvelopeCurve,
  VOXSCORE_PROFILES,
  bedLoopPlan,
  bedLoopFadeGain,
  previewBedLoopVoices,
  createBedAudioElement,
} from './voxScoreEngine';

const MOCK_SCENES: Scene[] = [
  {
    id: 's1',
    title: 'Hook',
    duration: 4,
    backgroundType: 'solid',
    backgroundColor: '#12151C',
    transition: 'dissolve',
    caption: 'Turn product telemetry into clear team decisions in seconds.',
    elements: [],
  },
  {
    id: 's2',
    title: 'Proof',
    duration: 4,
    backgroundType: 'solid',
    backgroundColor: '#171C28',
    transition: 'slide',
    caption: 'Watch live retention climb without writing a single spreadsheet formula.',
    elements: [],
  },
];

// Synthetic 8s voiceover: loud speech at 1.0..3.0s, deep breath pause at 3.8..4.8s, loud speech at 5.2..7.0s
function createMockVoiceover(): VoiceoverTrackMeta {
  const waveform: number[] = [];
  const total = 80;
  for (let i = 0; i < total; i++) {
    const t = (i / (total - 1)) * 8;
    if (t >= 1.0 && t <= 3.0) {
      waveform.push(0.84);
    } else if (t >= 3.6 && t <= 4.9) {
      waveform.push(0.04);
    } else if (t >= 5.2 && t <= 7.0) {
      waveform.push(0.8);
    } else {
      waveform.push(0.06);
    }
  }
  return {
    name: 'Demo Narration.mp3',
    audioUrl: '/assets/demo.mp3',
    durationSec: 8,
    waveform,
    beatTimes: [1.5, 5.8],
    pauseTimes: [4.2],
    cutMode: 'hybrid',
    visualStyle: 'editorial',
  };
}

test('VOXSCORE_PROFILES defines 5 distinct voice-reactive music profiles with valid acoustic ranges', () => {
  assert.equal(VOXSCORE_PROFILES.length, 5);
  const ids = new Set(VOXSCORE_PROFILES.map((p) => p.id));
  assert.equal(ids.size, 5);

  const base = createDefaultBackgroundMusicConfig('track-minimal-beat');
  const podcast = applyVoxScoreProfile(base, 'podcast-pocket');
  const cinema = applyVoxScoreProfile(base, 'cinema-swell');
  assert.ok(podcast.vocalPocketDb < cinema.vocalPocketDb);
  assert.ok(cinema.pauseBloom > podcast.pauseBloom);
});

test('computeVoxScoreReactionAtTime ducks music and carves 2.2kHz vocal pocket during speech, then blooms during pauses', () => {
  const config = createDefaultBackgroundMusicConfig('track-minimal-beat');
  const voiceover = createMockVoiceover();
  const envelope = extractVoiceEnvelopeCurve(voiceover, MOCK_SCENES, 80);

  // During active speech (t = 2.0s)
  const duringSpeech = computeVoxScoreReactionAtTime({
    config,
    envelope,
    timeSec: 2.0,
    totalDurationSec: 8,
  });

  // During deep breath pause (t = 4.2s)
  const duringPause = computeVoxScoreReactionAtTime({
    config,
    envelope,
    timeSec: 4.2,
    totalDurationSec: 8,
  });

  assert.equal(duringSpeech.phase, 'speech-duck');
  assert.ok(duringSpeech.targetGain < config.baseVolume * 0.55, 'Music must duck substantially under voice');
  assert.ok(duringSpeech.vocalPocketCutDb <= -5, '2.2kHz vocal pocket must carve under speech');
  assert.ok(duringSpeech.lowpassHz < 7000, 'Filter should warm up under narration');

  assert.equal(duringPause.phase, 'pause-bloom');
  assert.equal(duringPause.isPauseBloom, true);
  assert.ok(duringPause.targetGain > config.baseVolume, 'Music should bloom above base volume during breath pause');
  assert.ok(Math.abs(duringPause.vocalPocketCutDb) < 0.5, 'Vocal pocket should restore to ~0 dB during pause');
  assert.ok(duringPause.lowpassHz > 13000, 'Filter should open cleanly during pause');
});

test('predictive lookahead ducks music BEFORE speech onset and auto-sheds lead melody stem', () => {
  const config = {
    ...createDefaultBackgroundMusicConfig('track-minimal-beat'),
    lookaheadMs: 250,
    fadeInSec: 0,
    fadeOutSec: 0,
    stemShedding: true,
  };
  const voiceover = createMockVoiceover();
  const envelope = extractVoiceEnvelopeCurve(voiceover, MOCK_SCENES, 80);

  // 150ms BEFORE speech begins at 1.0s (t = 0.85s) -> lookahead should already begin ducking
  const justBeforeSpeech = computeVoxScoreReactionAtTime({
    config,
    envelope,
    timeSec: 0.85,
    totalDurationSec: 8,
  });
  const deepSpeech = computeVoxScoreReactionAtTime({
    config,
    envelope,
    timeSec: 2.2,
    totalDurationSec: 8,
  });
  const pause = computeVoxScoreReactionAtTime({
    config,
    envelope,
    timeSec: 4.2,
    totalDurationSec: 8,
  });

  assert.ok(justBeforeSpeech.voiceActivity > 0.3, 'Predictive lookahead must detect upcoming speech');
  assert.ok(justBeforeSpeech.targetGain < config.baseVolume * 0.85);
  assert.ok(
    deepSpeech.stems.melody < pause.stems.melody * 0.4,
    'Lead melody stem must auto-shed during dense narration'
  );
  assert.ok(deepSpeech.stems.bass > 0.65, 'Bass foundation stem should stay supportive under speech');
});

test('fade-in, fade-out, reactive bypass, and timeline automation curve generation work accurately', () => {
  const config = createDefaultBackgroundMusicConfig('track-minimal-beat');
  const voiceover = createMockVoiceover();
  const { envelope, points } = computeVoxScoreTimelineCurve(config, voiceover, MOCK_SCENES, 48);

  assert.equal(envelope.source, 'voiceover');
  assert.equal(points.length, 48);
  assert.ok(points[0].musicGain < 0.05, 'Fade-in starts near silence at t=0');
  assert.ok(points[points.length - 1].musicGain < 0.05, 'Fade-out ends near silence at end');

  // Caption-cadence fallback when no voiceover audio is uploaded yet
  const fallback = computeVoxScoreTimelineCurve(config, null, MOCK_SCENES, 48);
  assert.equal(fallback.envelope.source, 'caption-cadence');
  assert.equal(fallback.points.length, 48);

  // Reactive disabled maintains steady base volume in middle of timeline
  const nonReactive = computeVoxScoreReactionAtTime({
    config: { ...config, reactiveEnabled: false },
    envelope,
    timeSec: 2.0,
    totalDurationSec: 8,
  });
  assert.equal(nonReactive.phase, 'steady');
  assert.equal(nonReactive.vocalPocketCutDb, 0);
  assert.ok(Math.abs(nonReactive.targetGain - config.baseVolume) < 0.001);
});

test('bed loop crossfades tail into head with equal power, no hard wrap', () => {
  const plan = bedLoopPlan(125, 0, 400);
  assert.equal(plan.fadeSec, 2);
  assert.equal(plan.periodSec, 123);
  // Iterations start every period; each overlaps the previous tail.
  const starts = plan.iterations.map(i => i.startAt);
  assert.deepEqual(starts, [0, 123, 246, 369]);
  for (const iteration of plan.iterations) {
    assert.equal(iteration.bufferOffset, 0);
    assert.equal(iteration.fadeOutSec, 2);
  }
  // First head has no tail to crossfade from: no loop fade-in, the
  // reaction fadeInSec owns the intro (double fade buried the BGM
  // for the first second, owner 2026-12-24). Later heads crossfade.
  assert.deepEqual(plan.iterations.map(i => i.fadeInSec), [0, 2, 2, 2]);
  assert.equal(plan.iterations[0].fadeInFrom, 1);
  // Chunk restart inside cycle 0 keeps full loop gain too.
  const restart = bedLoopPlan(125, 1, 130);
  assert.equal(restart.iterations[0].bufferOffset, 1);
  assert.equal(restart.iterations[0].fadeInSec, 0);
  // Equal power through the overlap: in^2 + out^2 = 1 everywhere.
  for (let x = 0; x <= 1.0001; x += 0.05) {
    const power = bedLoopFadeGain('in', x) ** 2 + bedLoopFadeGain('out', x) ** 2;
    assert.ok(Math.abs(power - 1) < 1e-9, `power at ${x}`);
  }
  assert.equal(bedLoopFadeGain('in', 0), 0);
  assert.ok(Math.abs(bedLoopFadeGain('out', 1)) < 1e-12);
});

test('bed loop chunk restart lands on the same phase, even mid-fade', () => {
  // Continuous render at t=124 is 1s into the crossfade (period 123):
  // head at buffer 1 fading in from halfway, tail at buffer 124 out.
  const plan = bedLoopPlan(125, 124, 130);
  const [tail, head] = plan.iterations;
  assert.equal(tail.bufferOffset, 124);
  assert.equal(tail.fadeOutSec, 1);
  assert.equal(tail.fadeOutFrom, 0.5);
  assert.equal(head.bufferOffset, 1);
  assert.equal(head.fadeInSec, 1);
  assert.equal(head.fadeInFrom, 0.5);
  // Next iteration one period after the cycle start (t=246 -> +122).
  assert.equal(plan.iterations[2].startAt, 122);
  // Short beds fade proportionally, period stays positive.
  const short = bedLoopPlan(8, 0, 30);
  assert.equal(short.fadeSec, 2);
  assert.equal(short.periodSec, 6);
  const tiny = bedLoopPlan(4, 0, 30);
  assert.equal(tiny.fadeSec, 1);
  assert.equal(tiny.periodSec, 3);
});

test('preview bed voices match export loop plan at every project time', () => {
  const duration = 125;
  const plan = bedLoopPlan(duration, 0, 400);
  // Expected sounding voices derived from the export iterations.
  const expectedAt = (t: number) => plan.iterations
    .filter(i => t >= i.startAt && t < i.startAt + duration)
    .map(i => {
      const pos = t - i.startAt;
      let gain = 1;
      if (pos < i.fadeInSec) gain *= bedLoopFadeGain('in', pos / i.fadeInSec);
      const tail = duration - i.fadeOutSec;
      if (pos > tail) gain *= bedLoopFadeGain('out', (pos - tail) / i.fadeOutSec);
      return { positionSec: pos, gain };
    })
    .sort((a, b) => a.positionSec - b.positionSec);
  for (const t of [0, 1, 60, 122.9, 123, 124, 124.9, 125, 130, 246.5, 369.25, 399]) {
    const voices = previewBedLoopVoices(duration, t)
      .map(v => ({ positionSec: v.positionSec, gain: v.gain }))
      .sort((a, b) => a.positionSec - b.positionSec);
    const expected = expectedAt(t);
    assert.equal(voices.length, expected.length, `voice count at ${t}`);
    voices.forEach((voice, i) => {
      assert.ok(Math.abs(voice.positionSec - expected[i].positionSec) < 1e-9, `position at ${t}`);
      assert.ok(Math.abs(voice.gain - expected[i].gain) < 1e-9, `gain at ${t}`);
    });
    // Head and tail never share an element slot.
    const slots = previewBedLoopVoices(duration, t).map(v => v.slot);
    assert.equal(new Set(slots).size, slots.length, `slots at ${t}`);
  }
  // Mid-crossfade: equal power, tail near buffer end, head near start.
  const mid = previewBedLoopVoices(duration, 124);
  assert.equal(mid.length, 2);
  assert.ok(Math.abs(mid[0].gain ** 2 + mid[1].gain ** 2 - 1) < 1e-9);
  assert.deepEqual(mid.map(v => v.positionSec).sort((a, b) => a - b), [1, 124]);
  // Intro: first head at full loop gain from t=0 (no double fade).
  assert.deepEqual(previewBedLoopVoices(duration, 0), [{ slot: 0, positionSec: 0, gain: 1 }]);
  assert.equal(previewBedLoopVoices(duration, 1)[0].gain, 1);
  // Short bed fades proportionally; unknown duration stays silent-plan.
  assert.equal(previewBedLoopVoices(4, 3.5).length, 2);
  assert.deepEqual(previewBedLoopVoices(Number.NaN, 10), []);
  assert.deepEqual(previewBedLoopVoices(0, 10), []);
});

test('voice envelope resolution follows duration: a breath pause in a 10-minute video still blooms', () => {
  // Regression: the envelope was a fixed 96 samples for the whole
  // timeline (6.3s spacing at 10 min), so a real 1.2s pause never
  // appeared and ducking/bloom were blind on long videos.
  const scenes: Scene[] = Array.from({ length: 150 }, (_, i) => ({
    id: `s${i}`, title: '', duration: 4, backgroundType: 'solid',
    backgroundColor: '#000', transition: 'dissolve',
    caption: 'words spoken here now', elements: [],
  }));
  const waveform = Array.from({ length: 6000 }, (_, i) => {
    const t = (i / 5999) * 600;
    return t >= 300 && t <= 301.2 ? 0.04 : 0.85;
  });
  const voiceover: VoiceoverTrackMeta = {
    name: 'v.mp3', audioUrl: '', durationSec: 600, waveform,
    beatTimes: [], pauseTimes: [300.6], cutMode: 'hybrid', visualStyle: 'editorial',
  };
  const envelope = extractVoiceEnvelopeCurve(voiceover, scenes);
  assert.ok(600 / (envelope.samples.length - 1) <= 0.13, 'spacing stays ~125ms at 10 minutes');
  const config = createDefaultBackgroundMusicConfig('track-minimal-beat');
  const speech = computeVoxScoreReactionAtTime({ config, envelope, timeSec: 299, totalDurationSec: 600 });
  const pause = computeVoxScoreReactionAtTime({ config, envelope, timeSec: 300.6, totalDurationSec: 600 });
  assert.equal(speech.phase, 'speech-duck');
  assert.equal(pause.phase, 'pause-bloom');
  assert.ok(pause.targetGain > speech.targetGain * 1.5, 'BGM blooms in the pause, ducks under speech');
  // Requested count remains a floor on short videos; caption
  // fallback gets the same duration-aware spacing.
  assert.equal(extractVoiceEnvelopeCurve(createMockVoiceover(), MOCK_SCENES, 80).samples.length, 80);
  const captionEnv = extractVoiceEnvelopeCurve(null, scenes);
  assert.ok(600 / (captionEnv.samples.length - 1) <= 0.13);
  assert.ok(Math.min(...captionEnv.samples) < 0.17, 'caption breath dips survive sampling');
});

test('royalty bed element: crossOrigin set before src, else media source is silent', () => {
  // new Audio(url) starts a no-CORS load; a cross-origin Wikimedia
  // bed loaded that way is tainted and createMediaElementSource
  // outputs silence — BGM placed and playing, never heard.
  const order: string[] = [];
  const fake = {} as HTMLAudioElement;
  for (const key of ['crossOrigin', 'loop', 'preload', 'src'] as const) {
    Object.defineProperty(fake, key, {
      set(v: unknown) { order.push(`${key}=${String(v)}`); },
      get() { return undefined; },
    });
  }
  const url = 'https://upload.wikimedia.org/wikipedia/commons/transcoded/x/bed.ogg.mp3';
  assert.equal(createBedAudioElement(url, () => fake), fake);
  assert.deepEqual(order, [
    'crossOrigin=anonymous',
    'loop=false',
    'preload=auto',
    `src=${url}`,
  ]);
});
