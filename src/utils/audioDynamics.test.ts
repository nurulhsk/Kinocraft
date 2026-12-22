import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  AUDIO_DYNAMICS_BOUNDS as B,
  decideFoleyEqTrim,
  decideMusicEqPocket,
  decideTransition,
  decideVoiceChain,
  equalPowerCrossfade,
  gainDbToLinear,
  normalizeDuckingParams,
  sidechainDuckingEnvelope,
  transitionCrossfade,
} from './audioDynamics';

const inBounds = (v: number, [lo, hi]: readonly [number, number]) =>
  Number.isFinite(v) && v >= lo && v <= hi;

/* ------------------------------------------------------------- voice chain */

test('voice chain stays in bounds across extreme narration stats', () => {
  for (const peakDbfs of [-40, -12, -3, -0.2, 0, 5, NaN]) {
    for (const rmsDbfs of [-60, -30, -18, -6, 0, NaN]) {
      for (const sibilanceRatio of [0, 0.5, 1, undefined]) {
        for (const lowFreqRatio of [0, 1, undefined]) {
          const d = decideVoiceChain({ peakDbfs, rmsDbfs, sibilanceRatio, lowFreqRatio, speechDensity: 0.7 });
          assert.ok(inBounds(d.highPass.frequencyHz, B.highPassHz));
          assert.ok(inBounds(d.presenceEq.frequencyHz, B.presenceHz));
          assert.ok(inBounds(d.presenceEq.gainDb, B.presenceGainDb));
          assert.ok(inBounds(d.deEsser.frequencyHz, B.deEssHz));
          assert.ok(inBounds(d.deEsser.thresholdDb, B.deEssThresholdDb));
          assert.ok(inBounds(d.deEsser.maxReductionDb, B.deEssMaxReductionDb));
          assert.ok(inBounds(d.compressor.thresholdDb, B.compressorThresholdDb));
          assert.ok(inBounds(d.compressor.ratio, B.compressorRatio));
          assert.ok(inBounds(d.compressor.attackMs, B.compressorAttackMs));
          assert.ok(inBounds(d.compressor.releaseMs, B.compressorReleaseMs));
          assert.ok(inBounds(d.compressor.kneeDb, B.compressorKneeDb));
          assert.ok(inBounds(d.compressor.makeupGainDb, B.makeupGainDb));
          assert.ok(inBounds(d.limiter.ceilingDbfs, B.limiterCeilingDbfs));
          assert.ok(d.compressor.releaseMs > d.compressor.attackMs, 'release must exceed attack');
        }
      }
    }
  }
});

test('rumble raises the high-pass corner and steepens its slope', () => {
  const clean = decideVoiceChain({ peakDbfs: -3, rmsDbfs: -18, lowFreqRatio: 0 });
  const rumbly = decideVoiceChain({ peakDbfs: -3, rmsDbfs: -18, lowFreqRatio: 1 });
  assert.ok(rumbly.highPass.frequencyHz > clean.highPass.frequencyHz);
  assert.ok(rumbly.highPass.slopeDbPerOctave > clean.highPass.slopeDbPerOctave);
});

test('sibilant voice gets less presence boost, lower presence centre, stronger de-ess', () => {
  const smooth = decideVoiceChain({ peakDbfs: -3, rmsDbfs: -18, sibilanceRatio: 0.05 });
  const harsh = decideVoiceChain({ peakDbfs: -3, rmsDbfs: -18, sibilanceRatio: 0.95 });
  assert.ok(harsh.presenceEq.gainDb < smooth.presenceEq.gainDb);
  assert.ok(harsh.presenceEq.frequencyHz < smooth.presenceEq.frequencyHz);
  assert.ok(harsh.deEsser.thresholdDb < smooth.deEsser.thresholdDb);
  assert.ok(harsh.deEsser.maxReductionDb > smooth.deEsser.maxReductionDb);
  assert.equal(harsh.deEsser.enabled, true);
});

test('unknown sibilance gets a gentle de-ess safety net, not an aggressive one', () => {
  const unknown = decideVoiceChain({ peakDbfs: -3, rmsDbfs: -18 });
  const harsh = decideVoiceChain({ peakDbfs: -3, rmsDbfs: -18, sibilanceRatio: 1 });
  assert.equal(unknown.deEsser.enabled, true);
  assert.ok(unknown.deEsser.maxReductionDb < harsh.deEsser.maxReductionDb);
  assert.ok(unknown.deEsser.thresholdDb > harsh.deEsser.thresholdDb);
});

test('peaky delivery is compressed harder with a narrower knee than flat delivery', () => {
  const flat = decideVoiceChain({ peakDbfs: -10, rmsDbfs: -16 }); // crest 6
  const peaky = decideVoiceChain({ peakDbfs: -2, rmsDbfs: -24 }); // crest 22
  assert.ok(peaky.compressor.ratio > flat.compressor.ratio);
  assert.ok(peaky.compressor.kneeDb < flat.compressor.kneeDb);
  assert.ok(peaky.diagnostics.crestFactorDb > flat.diagnostics.crestFactorDb);
});

test('quiet narration receives makeup gain; loud narration does not', () => {
  const quiet = decideVoiceChain({ peakDbfs: -18, rmsDbfs: -32 });
  const loud = decideVoiceChain({ peakDbfs: -1, rmsDbfs: -13 });
  assert.ok(quiet.compressor.makeupGainDb > 2);
  assert.equal(loud.compressor.makeupGainDb, 0);
});

test('makeup gain never pushes the compressed peak into the limiter ceiling', () => {
  for (const peakDbfs of [-20, -10, -4, -1]) {
    for (const rmsDbfs of [-34, -24, -16]) {
      const d = decideVoiceChain({ peakDbfs, rmsDbfs });
      const postPeak = peakDbfs - d.diagnostics.estimatedGainReductionDb + d.compressor.makeupGainDb;
      assert.ok(postPeak <= d.limiter.ceilingDbfs + 1e-9, `postPeak ${postPeak} vs ceiling ${d.limiter.ceilingDbfs}`);
    }
  }
});

test('limiter ceiling request is clamped to the safe range', () => {
  assert.equal(decideVoiceChain({ peakDbfs: -3, rmsDbfs: -18 }, { ceilingDbfs: 0 }).limiter.ceilingDbfs, -0.3);
  assert.equal(decideVoiceChain({ peakDbfs: -3, rmsDbfs: -18 }, { ceilingDbfs: -9 }).limiter.ceilingDbfs, -3);
});

test('dense speech recovers the compressor faster than sparse speech', () => {
  const dense = decideVoiceChain({ peakDbfs: -3, rmsDbfs: -18, speechDensity: 1 });
  const sparse = decideVoiceChain({ peakDbfs: -3, rmsDbfs: -18, speechDensity: 0 });
  assert.ok(dense.compressor.releaseMs < sparse.compressor.releaseMs);
});

/* ------------------------------------------------------- music/foley pocket */

test('music pocket deepens with speech density and duck depth', () => {
  const sparse = decideMusicEqPocket({ duckDepthDb: 9, speechDensity: 0.1 });
  const dense = decideMusicEqPocket({ duckDepthDb: 9, speechDensity: 0.95 });
  assert.ok(dense.pocket.gainDb < sparse.pocket.gainDb, 'denser speech, deeper pocket');
  assert.ok(dense.pocket.q < sparse.pocket.q, 'denser speech, wider pocket');
  assert.ok(dense.pocket.frequencyHz > sparse.pocket.frequencyHz);
  const shallow = decideMusicEqPocket({ duckDepthDb: 2, speechDensity: 0.6 });
  const deep = decideMusicEqPocket({ duckDepthDb: 14, speechDensity: 0.6 });
  assert.ok(deep.pocket.gainDb < shallow.pocket.gainDb);
  assert.ok(deep.lowMidCut.gainDb < shallow.lowMidCut.gainDb);
});

test('music pocket is always a cut within bounds, and vanishes with no duck/density', () => {
  for (const duckDepthDb of [0, 4, 9, 18, 40, -12]) {
    for (const speechDensity of [0, 0.5, 1]) {
      const d = decideMusicEqPocket({ duckDepthDb, speechDensity });
      assert.ok(inBounds(d.pocket.gainDb, B.pocketGainDb));
      assert.ok(inBounds(d.pocket.frequencyHz, B.pocketHz));
      assert.ok(inBounds(d.pocket.q, B.pocketQ));
      assert.ok(d.lowMidCut.gainDb <= 0);
    }
  }
  assert.equal(decideMusicEqPocket({ duckDepthDb: 0, speechDensity: 0 }).pocket.gainDb, 0);
  // Negative depth is read as magnitude, same decision as positive.
  assert.deepEqual(
    decideMusicEqPocket({ duckDepthDb: -9, speechDensity: 0.6 }),
    decideMusicEqPocket({ duckDepthDb: 9, speechDensity: 0.6 }),
  );
});

test('pocket centres near the known voice presence band', () => {
  const d = decideMusicEqPocket({ duckDepthDb: 9, speechDensity: 0.6, voicePresenceHz: 4_200 });
  assert.ok(d.pocket.frequencyHz > 3_200 && d.pocket.frequencyHz <= 5_000);
});

test('foley trim fences extremes harder as speech density rises', () => {
  const sparse = decideFoleyEqTrim({ duckDepthDb: 9, speechDensity: 0.1 });
  const dense = decideFoleyEqTrim({ duckDepthDb: 9, speechDensity: 0.95 });
  assert.ok(dense.gainDb < sparse.gainDb);
  assert.ok(dense.highPassHz > sparse.highPassHz);
  assert.ok(dense.presenceCut.gainDb < sparse.presenceCut.gainDb);
  assert.ok(dense.lowPassHz < sparse.lowPassHz);
  for (const d of [sparse, dense]) {
    assert.ok(d.gainDb <= 0 && d.presenceCut.gainDb <= 0);
    assert.ok(d.highPassHz < d.presenceCut.frequencyHz && d.presenceCut.frequencyHz < d.lowPassHz);
  }
});

/* --------------------------------------------------------- ducking envelope */

const PARAMS = { depthDb: 10, attackMs: 40, holdMs: 220, releaseMs: 380, lookaheadMs: 0, sampleIntervalMs: 10 };
const run = (value: number, count: number) => Array.from({ length: count }, () => value);

test('silence yields exact unity gain', () => {
  const env = sidechainDuckingEnvelope(run(0, 200), PARAMS);
  assert.equal(env.length, 200);
  assert.ok(env.every((g) => g === 0));
  assert.deepEqual(sidechainDuckingEnvelope([], PARAMS), []);
});

test('sustained speech reaches (nearly) full duck depth and recovers to unity', () => {
  const activity = [...run(0, 20), ...run(1, 150), ...run(0, 300)];
  const env = sidechainDuckingEnvelope(activity, PARAMS);
  const deepest = Math.min(...env);
  assert.ok(deepest <= -9.8 && deepest >= -10, `deepest ${deepest}`);
  assert.equal(env[env.length - 1], 0, 'fully recovered after release');
  assert.ok(env.every((g) => g <= 0 && g >= -10));
});

test('quiet speech below threshold does not duck; mid speech ducks partially', () => {
  assert.ok(sidechainDuckingEnvelope(run(0.1, 100), PARAMS).every((g) => g === 0));
  const mid = sidechainDuckingEnvelope(run(0.55, 200), PARAMS);
  const deepest = Math.min(...mid);
  assert.ok(deepest < -2 && deepest > -9, `partial duck ${deepest}`);
});

test('hold prevents pumping on rapid activity toggles', () => {
  // 50 ms on / 50 ms off for 3 s: gaps are far shorter than the 220 ms hold,
  // so once ducked the envelope must never recover mid-train.
  const activity: number[] = [];
  for (let cycle = 0; cycle < 30; cycle++) activity.push(...run(1, 5), ...run(0, 5));
  const env = sidechainDuckingEnvelope(activity, PARAMS);
  for (let i = 1; i < env.length; i++) {
    assert.ok(env[i] <= env[i - 1] + 1e-9, `recovered during toggle train at ${i}: ${env[i - 1]} -> ${env[i]}`);
  }
  assert.ok(Math.min(...env) <= -9.5, 'toggle train still reaches near-full depth');
});

test('envelope is smooth: bounded per-sample steps', () => {
  const activity = [...run(0, 10), ...run(1, 100), ...run(0, 200)];
  const env = sidechainDuckingEnvelope(activity, PARAMS);
  const maxStep = 10 * (1 - Math.exp(-10 / PARAMS.attackMs)) + 0.01;
  for (let i = 1; i < env.length; i++) {
    assert.ok(Math.abs(env[i] - env[i - 1]) <= maxStep, `step at ${i}`);
  }
});

test('lookahead ducks before the speech onset', () => {
  const activity = [...run(0, 50), ...run(1, 100)];
  const noLook = sidechainDuckingEnvelope(activity, PARAMS);
  const look = sidechainDuckingEnvelope(activity, { ...PARAMS, lookaheadMs: 100 });
  assert.equal(noLook[45], 0);
  assert.ok(look[45] < -1, `already ducking 50 ms before onset: ${look[45]}`);
});

test('ducking params enforce release >= attack and sane bounds', () => {
  const p = normalizeDuckingParams({ attackMs: 200, releaseMs: 30, depthDb: -25, holdMs: 5_000 });
  assert.ok(p.releaseMs >= p.attackMs);
  assert.equal(p.depthDb, 18);
  assert.ok(p.holdMs <= 800);
  const fast = normalizeDuckingParams({ attackMs: 5, releaseMs: 10 });
  assert.ok(fast.releaseMs >= 80, 'release floor prevents pumping');
  assert.ok(normalizeDuckingParams().releaseMs >= normalizeDuckingParams().attackMs);
});

test('malformed activity samples never produce invalid gain', () => {
  const env = sidechainDuckingEnvelope([NaN, Infinity, -3, 5, 0.8, 1, 0], PARAMS);
  assert.ok(env.every((g) => Number.isFinite(g) && g <= 0 && g >= -10));
});

/* ------------------------------------------------------------- transitions */

test('equal-power crossfade preserves power at every point', () => {
  for (const points of [2, 3, 17, 101]) {
    const curve = equalPowerCrossfade(points);
    assert.equal(curve.length, points);
    assert.deepEqual([curve[0].fadeOut, curve[0].fadeIn], [1, 0]);
    const last = curve[curve.length - 1];
    assert.deepEqual([last.fadeOut, last.fadeIn], [0, 1]);
    for (const p of curve) {
      assert.ok(Math.abs(p.fadeOut ** 2 + p.fadeIn ** 2 - 1) < 1e-12, `power at t=${p.t}`);
      assert.ok(p.fadeOut >= 0 && p.fadeOut <= 1 && p.fadeIn >= 0 && p.fadeIn <= 1);
    }
    for (let i = 1; i < curve.length; i++) {
      assert.ok(curve[i].fadeIn >= curve[i - 1].fadeIn);
      assert.ok(curve[i].fadeOut <= curve[i - 1].fadeOut);
    }
  }
});

test('transition durations order cut < pop < wipe < chapter, levels stay under voice', () => {
  const cut = decideTransition({ type: 'cut' });
  const pop = decideTransition({ type: 'pop' });
  const wipe = decideTransition({ type: 'wipe' });
  const chapter = decideTransition({ type: 'chapter' });
  assert.ok(cut.crossfadeMs < pop.crossfadeMs);
  assert.ok(pop.crossfadeMs < wipe.crossfadeMs);
  assert.ok(wipe.crossfadeMs < chapter.crossfadeMs);
  assert.ok(cut.crossfadeMs >= 8, 'even a cut gets a click-guard micro-fade');
  for (const d of [cut, pop, wipe, chapter]) {
    assert.equal(d.curve, 'equal-power');
    assert.ok(inBounds(d.stingerLevelDb, B.transitionLevelDb));
    assert.ok(inBounds(d.whooshLevelDb, B.transitionLevelDb));
    assert.ok(d.preRollMs >= 0 && d.preRollMs <= d.crossfadeMs);
  }
  assert.ok(wipe.whooshLevelDb > chapter.whooshLevelDb, 'whoosh carries the wipe');
  assert.ok(chapter.stingerLevelDb > cut.stingerLevelDb, 'chapter stinger may bloom');
});

test('short scenes cap the fade; narration across boundary shortens and tucks', () => {
  const capped = decideTransition({ type: 'chapter', sceneDurationSec: 2 });
  assert.ok(capped.crossfadeMs <= 500);
  const plain = decideTransition({ type: 'wipe' });
  const underVoice = decideTransition({ type: 'wipe', narrationAcrossBoundary: true });
  assert.ok(underVoice.crossfadeMs < plain.crossfadeMs);
  assert.ok(underVoice.whooshLevelDb < plain.whooshLevelDb);
  assert.ok(underVoice.stingerLevelDb < plain.stingerLevelDb);
});

test('tempo breathes the fade within bounds; cut ignores tempo', () => {
  const slow = decideTransition({ type: 'wipe', tempoBpm: 70 });
  const fast = decideTransition({ type: 'wipe', tempoBpm: 170 });
  assert.ok(slow.crossfadeMs > fast.crossfadeMs);
  assert.equal(decideTransition({ type: 'cut', tempoBpm: 170 }).crossfadeMs, decideTransition({ type: 'cut' }).crossfadeMs);
});

test('transitionCrossfade bundles a decision with its curve', () => {
  const { decision, curve } = transitionCrossfade({ type: 'pop' }, 9);
  assert.equal(decision.type, 'pop');
  assert.equal(curve.length, 9);
  assert.ok(Math.abs(curve[4].fadeOut ** 2 + curve[4].fadeIn ** 2 - 1) < 1e-12);
});

test('gainDbToLinear converts and sanitizes', () => {
  assert.equal(gainDbToLinear(0), 1);
  assert.ok(Math.abs(gainDbToLinear(-6) - 0.5012) < 1e-3);
  assert.equal(gainDbToLinear(NaN), 1);
});
