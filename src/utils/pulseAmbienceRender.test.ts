import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ambienceBedPhase, ambienceVoicesAt, hasAmbience } from './pulseAmbienceRender';
import { decideAmbience } from './audioAmbienceSync';
import type { VideoProject } from '../types/studio';

const mix = (ambienceBed: string, ambienceDb = -24, silence = false) => ({
  segmentIndex: 0, musicLevel: .65, duckDepthDb: 9, duckAttackMs: 60,
  duckHoldMs: 200, duckReleaseMs: 500, duckLookaheadMs: 90,
  foleyLevel: .65, foleyBudget: 1, ambienceDb, ambienceBed,
  loudnessTargetLufs: -16, truePeakCeilingDbtp: -1,
  eqPocket: { freqHz: 2200, gainDb: -5, q: 1.4 },
  voiceChain: { highPassHz: 80, presenceGainDb: 2.5, deEssDb: 2, compThresholdDb: -18, compRatio: 3, compAttackMs: 10, compReleaseMs: 220 },
  transition: 'none', transitionLevelDb: 0, speechDensity: .6, silence, reasons: [],
});
const project = (scenes: unknown[], extra: object = {}) => ({
  audioVolume: 1, audioMuted: false, scenes, ...extra,
}) as unknown as VideoProject;
const scene = (duration: number, bed: string, db = -24, silence = false) => ({
  id: `s${Math.random()}`, duration, caption: 'line', elements: [],
  pulseAudioMix: mix(bed, db, silence),
});

test('planned ambience bed actually sounds at its planned level under voice', () => {
  const p = project([scene(10, 'ocean', -23), scene(10, 'ocean', -23)]);
  const voices = ambienceVoicesAt(p, 5);
  assert.equal(voices.length, 1);
  assert.equal(voices[0].bed, 'ocean');
  // -23dB -> .071 linear, x.9 headroom; faint under narration,
  // never floored up toward the voice.
  assert.ok(Math.abs(voices[0].gain - Math.pow(10, -23 / 20) * .9) < .001, `${voices[0].gain}`);
  assert.ok(voices[0].gain < .1);
  assert.equal(hasAmbience(p), true);
});

test('bed change crossfades, silence and no-bed scenes stay dry', () => {
  const p = project([scene(10, 'rain'), scene(10, 'city'), scene(10, 'none'), scene(10, 'ocean', -24, true)]);
  const mid = ambienceVoicesAt(p, 10);
  assert.deepEqual(mid.map(v => v.bed).sort(), ['city', 'rain']);
  assert.ok(mid.every(v => v.gain > 0 && v.gain < .08));
  assert.deepEqual(ambienceVoicesAt(p, 25), [], 'no-bed scene is dry');
  assert.deepEqual(ambienceVoicesAt(p, 35), [], 'directed silence is dry');
  assert.deepEqual(ambienceVoicesAt(project([scene(10, 'rain')], { audioMuted: true }), 5), []);
});

test('owner verdict: manual AudioMaster scales ambience by her foley slider, never mutes it', () => {
  const auto = ambienceVoicesAt(project([scene(10, 'rain')]), 5)[0].gain;
  const balanced = project([scene(10, 'rain')], {
    audioMaster: { enabled: true, voice: 1, music: .65, foley: .7, musicDuck: .35, foleyDuck: .5, headroom: .9 },
  });
  const balancedGain = ambienceVoicesAt(balanced, 5)[0]?.gain ?? 0;
  assert.ok(balancedGain > 0, 'enabling Balanced must not silence the rain bed');
  assert.ok(Math.abs(balancedGain - auto * .7) < .001, `${balancedGain} vs ${auto * .7}`);
  assert.equal(hasAmbience(balanced), true, 'offline export still renders the bed');
  // Her foley slider is the control: max restores the auto level,
  // zero (Voice only) silences ambience with the rest of foley.
  const foleyMax = project([scene(10, 'rain')], {
    audioMaster: { enabled: true, voice: 1, music: .65, foley: 1, musicDuck: .35, foleyDuck: .5, headroom: .9 },
  });
  assert.ok(Math.abs((ambienceVoicesAt(foleyMax, 5)[0]?.gain ?? 0) - auto) < .001);
  const voiceOnly = project([scene(10, 'rain')], {
    audioMaster: { enabled: true, voice: 1, music: 0, foley: 0, musicDuck: 0, foleyDuck: 0, headroom: .95 },
  });
  assert.deepEqual(ambienceVoicesAt(voiceOnly, 5), [], 'Voice only stays voice only');
  assert.equal(hasAmbience(voiceOnly), false);
});

test('metaphor lines summon no literal bed (owner: illogical sound)', () => {
  for (const caption of [
    'An ocean of data is coming',
    'Waves of anger swept the country',
    'The market crashed in the morning',
    'There is room for improvement here',
    'Wall Street reacted to the news',
    'A wind of change is blowing',
  ]) {
    const d = decideAmbience({ caption, durationSec: 4 });
    assert.equal(d.bed, 'none', caption);
  }
  // Literal scene-setting still earns its bed.
  assert.equal(decideAmbience({ caption: 'Rain fell on the village all night', durationSec: 4 }).bed, 'rain');
  assert.equal(decideAmbience({ caption: 'At the bottom of the ocean, no sunlight reaches', durationSec: 4 }).bed, 'ocean');
});

test('owner verdict: ambience bed phase survives offline chunk joins', () => {
  // Offline export: 10s chunks, 5s warmup, fresh engine per chunk.
  // Chunk A starts at project 0; chunk B warms up from project 5
  // and its output begins at the join, project 10. Buffer position
  // and swell phase at the join must agree across chunks, or the
  // bed jumps level under the voice every 10 seconds.
  const rate = 0.075; // ocean swell
  const a = ambienceBedPhase(0, rate);
  const b = ambienceBedPhase(5, rate);
  const posA = (a.bufferOffsetSec + 10) % 4;
  const posB = (b.bufferOffsetSec + 5) % 4;
  assert.ok(Math.abs(posA - posB) < 1e-9, `buffer ${posA} vs ${posB}`);
  const swellA = Math.sin(a.swellPhaseRad + 2 * Math.PI * rate * 10);
  const swellB = Math.sin(b.swellPhaseRad + 2 * Math.PI * rate * 5);
  assert.ok(Math.abs(swellA - swellB) < 1e-9, `swell ${swellA} vs ${swellB}`);
  // A bed first wanted mid-chunk (project 12, ctx 7, chunk from 5)
  // is anchored at project 5, so at ctx 7 it is in phase with 12.
  const mid = ambienceBedPhase(12 - 7, rate);
  assert.ok(Math.abs(((mid.bufferOffsetSec + 7) % 4) - (12 % 4)) < 1e-9);
});
