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
