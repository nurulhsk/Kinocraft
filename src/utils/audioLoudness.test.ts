import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  measureLoudness,
  decideNormalization,
  planNormalization,
  dialogueIntelligibility,
  planSegmentContinuity,
  LOUDNESS_TARGETS_DB,
} from './audioLoudness';

const approx = (actual: number | null, expected: number, tolerance = 0.05) => {
  assert.ok(actual !== null, `expected ~${expected}, got null`);
  assert.ok(
    Math.abs((actual as number) - expected) <= tolerance,
    `expected ~${expected} ±${tolerance}, got ${actual}`,
  );
};
const constant = (peak: number, buckets = 100) => new Array<number>(buckets).fill(peak);

/* Measurement */

test('silence measures as null loudness, never a number to boost', () => {
  const m = measureLoudness(constant(0));
  assert.equal(m.integratedLufs, null);
  assert.equal(m.shortTermMaxLufs, null);
  assert.equal(m.loudnessRangeLu, null);
  assert.equal(m.truePeakDbtp, null);
  assert.equal(m.crestFactorDb, null);
  assert.equal(m.silenceRatio, 1);
  assert.deepEqual(m.warnings, ['silence']);
  const d = decideNormalization(m);
  assert.equal(d.gainDb, 0);
  assert.equal(d.boundedBy, 'silence');
  assert.equal(d.limiter.required, false);
});

test('empty and invalid envelopes are silence, with no NaN anywhere', () => {
  for (const peaks of [[], [NaN, Infinity, -1, 0]]) {
    const m = measureLoudness(peaks);
    assert.equal(m.integratedLufs, null);
    assert.equal(m.silenceRatio, 1);
    assert.ok(Object.values(m).every((v) => typeof v !== 'number' || Number.isFinite(v)));
  }
});

test('constant tone is sine-calibrated: 0.5 peak reads -9.03 LUFS, crest 3.01', () => {
  const m = measureLoudness(constant(0.5));
  approx(m.integratedLufs, -9.03);
  approx(m.shortTermMaxLufs, -9.03);
  approx(m.truePeakDbtp, -6.02);
  approx(m.samplePeakDbfs, -6.02);
  approx(m.crestFactorDb, 3.01);
  approx(m.loudnessRangeLu, 0, 0.01);
  assert.equal(m.silenceRatio, 0);
  assert.equal(m.clippedBuckets, 0);
  assert.equal(m.durationSec, 10);
});

test('single bucket still measures, with zero loudness range', () => {
  const m = measureLoudness([0.5]);
  approx(m.integratedLufs, -9.03);
  approx(m.shortTermMaxLufs, -9.03);
  assert.equal(m.loudnessRangeLu, 0);
});

test('gating excludes silence from integrated loudness', () => {
  const m = measureLoudness([...constant(0.5), ...constant(0)]);
  // Ungated RMS is dragged ~3 dB down by the silent half; gated integrated
  // stays at the loud half's level.
  approx(m.rmsDbfs, -12.04, 0.1);
  approx(m.integratedLufs, -9.03, 0.5);
  assert.ok((m.integratedLufs as number) > (m.rmsDbfs as number) + 2);
  assert.equal(m.silenceRatio, 0.5);
  assert.ok(m.gatedBlockRatio > 0.4 && m.gatedBlockRatio < 0.6);
});

test('relative gate excludes passages far below the programme level', () => {
  const m = measureLoudness([...constant(0.5), ...constant(0.005)]);
  approx(m.integratedLufs, -9.03, 0.5);
});

test('loudness range and short-term max capture a loud/quiet arc', () => {
  const m = measureLoudness([...constant(0.5), ...constant(0.05)]);
  assert.ok((m.loudnessRangeLu as number) > 12, `LRA ${m.loudnessRangeLu}`);
  approx(m.shortTermMaxLufs, -9.03, 0.1);
  assert.ok((m.shortTermMaxLufs as number) >= (m.integratedLufs as number));
});

test('clipping input is reported, not clamped away', () => {
  const m = measureLoudness(constant(1.2));
  assert.equal(m.clippedBuckets, 100);
  assert.equal(m.clippingRatio, 1);
  approx(m.truePeakDbtp, 1.58);
  assert.ok(m.warnings.includes('clipping'));
  const d = decideNormalization(m);
  assert.ok((d.predictedTruePeakDbtp as number) <= -1 + 1e-9);
});

test('spiky programme warns on crest; very quiet programme warns on level', () => {
  const spiky = constant(0.02, 1000).map((p, i) => (i % 100 === 0 ? 0.99 : p));
  const m = measureLoudness(spiky);
  assert.ok((m.crestFactorDb as number) > 20);
  assert.ok(m.warnings.includes('high-crest'));
  assert.ok(measureLoudness(constant(0.002)).warnings.includes('very-quiet'));
});

test('measurement is deterministic and does not mutate its input', () => {
  const peaks = [...constant(0.4, 50), ...constant(0.1, 50)];
  const copy = [...peaks];
  assert.deepEqual(measureLoudness(peaks), measureLoudness(peaks));
  assert.deepEqual(peaks, copy);
});

/* Normalization */

test('dialogue default targets -16 LUFS with no limiter when headroom allows', () => {
  const d = decideNormalization({ integratedLufs: -26, truePeakDbtp: -12 });
  assert.equal(d.targetLufs, -16);
  approx(d.gainDb, 10, 1e-9);
  approx(d.predictedIntegratedLufs, -16, 1e-9);
  approx(d.predictedTruePeakDbtp, -2, 1e-9);
  assert.equal(d.limiter.required, false);
  assert.equal(d.targetReached, true);
  assert.equal(d.boundedBy, 'target');
  approx(d.gainLinear, Math.pow(10, 10 / 20), 1e-9);
});

test('streaming and broadcast presets target -14 and -23 LUFS', () => {
  assert.equal(LOUDNESS_TARGETS_DB.dialogue, -16);
  const base = { integratedLufs: -20, truePeakDbtp: -20 };
  approx(decideNormalization(base, { preset: 'streaming' }).gainDb, 6, 1e-9);
  approx(decideNormalization(base, { preset: 'broadcast' }).gainDb, -3, 1e-9);
  // An explicit target wins over a preset.
  approx(
    decideNormalization(base, { preset: 'broadcast', targetLufs: -18 }).gainDb,
    2,
    1e-9,
  );
});

test('boost is bounded; unreachable target reports its shortfall', () => {
  const d = decideNormalization({ integratedLufs: -50, truePeakDbtp: -40 });
  approx(d.gainDb, 12, 1e-9);
  assert.equal(d.boundedBy, 'gain-limit');
  assert.equal(d.targetReached, false);
  approx(d.shortfallDb, 22, 1e-9);
});

test('limiter absorbs overshoot so target gain stays under the ceiling', () => {
  const d = decideNormalization({ integratedLufs: -20, truePeakDbtp: -3 });
  approx(d.gainDb, 4, 1e-9);
  assert.equal(d.limiter.required, true);
  assert.equal(d.limiter.thresholdDbtp, -1);
  approx(d.limiter.gainReductionDb, 2, 1e-9);
  approx(d.predictedTruePeakDbtp, -1, 1e-9);
  assert.equal(d.targetReached, true);
  assert.equal(d.boundedBy, 'true-peak-ceiling');
});

test('beyond the limiter limit, gain gives way and the ceiling still holds', () => {
  const d = decideNormalization({ integratedLufs: -24, truePeakDbtp: -3 });
  approx(d.gainDb, 5, 1e-9);
  approx(d.limiter.gainReductionDb, 3, 1e-9);
  approx(d.predictedTruePeakDbtp, -1, 1e-9);
  approx(d.shortfallDb, 3, 1e-9);
  assert.equal(d.boundedBy, 'limiter-limit');
});

test('with the limiter disallowed, gain is capped at the ceiling headroom', () => {
  const d = decideNormalization(
    { integratedLufs: -20, truePeakDbtp: -3 },
    { allowLimiter: false },
  );
  approx(d.gainDb, 2, 1e-9);
  assert.equal(d.limiter.required, false);
  approx(d.predictedTruePeakDbtp, -1, 1e-9);
  assert.equal(d.boundedBy, 'true-peak-ceiling');
});

test('normalization never predicts clipping, across levels and crests', () => {
  for (const integratedLufs of [-45, -35, -26, -20, -16, -10, -5]) {
    for (const crest of [3, 9, 15, 21]) {
      for (const preset of ['dialogue', 'streaming', 'broadcast'] as const) {
        const d = decideNormalization(
          { integratedLufs, truePeakDbtp: integratedLufs + crest },
          { preset },
        );
        assert.ok(
          (d.predictedTruePeakDbtp as number) <= -1 + 1e-9,
          `${integratedLufs} LUFS crest ${crest} ${preset}: TP ${d.predictedTruePeakDbtp}`,
        );
        assert.ok(d.gainDb <= 12 + 1e-9);
        assert.ok(d.limiter.gainReductionDb <= 3 + 1e-9);
      }
    }
  }
  // Already-clipping input is cut hard enough even past the gain floor.
  const hot = decideNormalization({ integratedLufs: -30, truePeakDbtp: 30 });
  assert.ok((hot.predictedTruePeakDbtp as number) <= -1 + 1e-9);
});

test('planNormalization measures and decides in one call', () => {
  const { measurement, decision } = planNormalization(constant(0.1));
  approx(measurement.integratedLufs, -23.01);
  approx(decision.predictedIntegratedLufs, -16, 0.05);
  assert.equal(decision.targetReached, true);
});

/* Dialogue intelligibility */

test('intelligibility score orders strictly by voice-over-music distance', () => {
  const scores = [-34, -26, -18, -10].map(
    (musicLufs) => dialogueIntelligibility({ voiceLufs: -16, musicLufs }).score,
  );
  for (let i = 0; i < scores.length - 1; i++) {
    assert.ok(scores[i] > scores[i + 1], `scores ${scores}`);
  }
  assert.equal(
    dialogueIntelligibility({ voiceLufs: -16, musicLufs: -34 }).grade,
    'excellent',
  );
  assert.equal(
    dialogueIntelligibility({ voiceLufs: -16, musicLufs: -10 }).grade,
    'unintelligible',
  );
});

test('music-under-voice recommendation ducks to 14 dB of headroom, never raises', () => {
  const buried = dialogueIntelligibility({ voiceLufs: -16, musicLufs: -20 });
  approx(buried.currentHeadroomDb, 4, 1e-9);
  approx(buried.recommendedMusicLufs, -30, 1e-9);
  approx(buried.recommendedMusicAdjustmentDb, -10, 1e-9);

  const safe = dialogueIntelligibility({ voiceLufs: -16, musicLufs: -34 });
  approx(safe.availableHeadroomDb, 4, 1e-9);
  assert.equal(safe.recommendedMusicAdjustmentDb, 0);
});

test('noise power-sums with music, and a buried voice level caps the score', () => {
  const musicOnly = dialogueIntelligibility({ voiceLufs: -16, musicLufs: -30 });
  const withNoise = dialogueIntelligibility({
    voiceLufs: -16,
    musicLufs: -30,
    noiseLufs: -30,
  });
  assert.ok(withNoise.score < musicOnly.score);
  approx(withNoise.snrDb, 10.99, 0.01);

  const quietVoice = dialogueIntelligibility({ voiceLufs: -38, musicLufs: -56 });
  const programmeVoice = dialogueIntelligibility({ voiceLufs: -16, musicLufs: -34 });
  assert.ok(quietVoice.score < programmeVoice.score);

  assert.equal(dialogueIntelligibility({ voiceLufs: null, musicLufs: -20 }).score, 0);
  const noMusic = dialogueIntelligibility({ voiceLufs: -16 });
  assert.equal(noMusic.snrDb, null);
  assert.equal(noMusic.recommendedMusicAdjustmentDb, null);
  approx(noMusic.recommendedMusicLufs, -30, 1e-9);
});

/* Segment continuity */

test('continuity smoothing removes adjacent jumps with a least-squares ride', () => {
  const plan = planSegmentContinuity([
    { integratedLufs: -16 },
    { integratedLufs: -28 },
    { integratedLufs: -16 },
  ]);
  assert.deepEqual(
    plan.segments.map((s) => s.desiredGainDb),
    [0, 12, 0],
  );
  const gains = plan.segments.map((s) => s.gainDb);
  approx(gains[0], 3, 0.05);
  approx(gains[1], 6, 0.05);
  approx(gains[2], 3, 0.05);
  assert.ok(plan.maxAdjacentStepDb <= 3 + 1e-9);
  assert.equal(plan.stepLimitRespected, true);
  assert.equal(plan.smoothed, true);
});

test('already-smooth segments keep their exact desired gains', () => {
  const plan = planSegmentContinuity([
    { integratedLufs: -18 },
    { integratedLufs: -17 },
    { integratedLufs: -16 },
  ]);
  assert.deepEqual(
    plan.segments.map((s) => s.gainDb),
    [2, 1, 0],
  );
  assert.equal(plan.smoothed, false);
  assert.deepEqual(
    plan.segments.map((s) => s.predictedLufs),
    [-16, -16, -16],
  );
});

test('without neighbour boost, smoothing only ever pulls gains down', () => {
  const plan = planSegmentContinuity(
    [{ integratedLufs: -16 }, { integratedLufs: -28 }, { integratedLufs: -16 }],
    { allowNeighbourBoost: false },
  );
  approx(plan.segments[0].gainDb, 0, 1e-9);
  approx(plan.segments[1].gainDb, 3, 0.05);
  approx(plan.segments[2].gainDb, 0, 1e-9);
  assert.equal(plan.stepLimitRespected, true);
});

test('arc-aware targets let a climax sit louder and a quiet beat softer', () => {
  const plan = planSegmentContinuity([
    { integratedLufs: -16, role: 'dialogue' },
    { integratedLufs: -16, role: 'climax' },
    { integratedLufs: -16, role: 'dialogue' },
  ]);
  assert.deepEqual(
    plan.segments.map((s) => s.roleTargetLufs),
    [-16, -14, -16],
  );
  // The climax lands 2 dB over its dialogue neighbours, inside the step limit.
  approx(plan.segments[1].predictedLufs, -14, 1e-9);
  approx(plan.segments[0].predictedLufs, -16, 1e-9);
  const quiet = planSegmentContinuity([{ integratedLufs: -16, role: 'quiet' }]);
  assert.equal(quiet.segments[0].roleTargetLufs, -18);
  approx(quiet.segments[0].predictedLufs, -18, 1e-9);
  // An explicit arc offset is clamped to the allowance bound.
  const clamped = planSegmentContinuity([{ integratedLufs: -16, arcOffsetDb: 10 }]);
  assert.equal(clamped.segments[0].roleTargetLufs, -14);
});

test('true-peak ceiling caps a segment and smoothing cannot raise it back', () => {
  const plan = planSegmentContinuity([
    { integratedLufs: -28 },
    { integratedLufs: -28, truePeakDbtp: -0.5 },
    { integratedLufs: -28 },
  ]);
  const capped = plan.segments[1];
  assert.ok(capped.gainDb <= -0.5 + 1e-9, `gain ${capped.gainDb}`);
  assert.equal(capped.truePeakCapped, true);
  assert.equal(plan.stepLimitRespected, true);
  assert.ok(plan.segments[0].gainDb < 12);
});

test('silent segments interpolate gain and never constrain neighbours', () => {
  const plan = planSegmentContinuity([
    { integratedLufs: -16 },
    { integratedLufs: null },
    { integratedLufs: -28 },
  ]);
  const silent = plan.segments[1];
  assert.equal(silent.silent, true);
  assert.equal(silent.desiredGainDb, null);
  assert.equal(silent.predictedLufs, null);
  assert.ok(Number.isFinite(silent.gainDb));
  assert.equal(plan.stepLimitRespected, true);

  const allSilent = planSegmentContinuity([{ integratedLufs: null }, { integratedLufs: null }]);
  assert.deepEqual(
    allSilent.segments.map((s) => s.gainDb),
    [0, 0],
  );
  assert.deepEqual(planSegmentContinuity([]).segments, []);
});

test('an infeasible step limit is reported, with the ceiling still protected', () => {
  const plan = planSegmentContinuity(
    [
      { integratedLufs: -16, truePeakDbtp: 19 },
      { integratedLufs: -28 },
    ],
    { minGainDb: 0 },
  );
  approx(plan.segments[0].gainDb, -20, 1e-9);
  assert.equal(plan.stepLimitRespected, false);
  assert.ok(plan.maxAdjacentStepDb > plan.maxStepDb);
});

test('continuity plan is deterministic and does not mutate segments', () => {
  const segments = [
    { id: 'a', integratedLufs: -20, role: 'dialogue' as const },
    { id: 'b', integratedLufs: -12, role: 'climax' as const },
  ];
  const copy = structuredClone(segments);
  assert.deepEqual(planSegmentContinuity(segments), planSegmentContinuity(segments));
  assert.deepEqual(segments, copy);
  assert.equal(planSegmentContinuity(segments).segments[0].id, 'a');
});
