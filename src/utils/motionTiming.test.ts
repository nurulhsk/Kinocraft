import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BEZIER_EASING_PRESETS,
  DEFAULT_MOTION_CAPS,
  EASING_NAMES,
  MAX_EASING_OVERSHOOT,
  auditMotionSafety,
  backEasing,
  bounceEasing,
  cubicBezierEasing,
  decideDuration,
  easingByName,
  easingExtrema,
  elasticEasing,
  isOvershootingEasing,
  narrationBeats,
  normalizePose,
  planAnticipationOvershoot,
  recommendEasing,
  reducedMotionPlan,
  reducedMotionVariant,
  sampleEasing,
  sampleKeyframePlan,
  scheduleStagger,
  type BezierEasingName,
  type EasingName,
} from './motionTiming';

const near = (actual: number, expected: number, eps = 1e-6): void =>
  assert.ok(Math.abs(actual - expected) <= eps, `${actual} !~= ${expected}`);

const scan = (fn: (t: number) => number, n = 1000): number[] =>
  Array.from({ length: n + 1 }, (_, i) => fn(i / n));

// --- Easing library ---------------------------------------------------------

test('every easing hits exact endpoints and clamps outside [0,1]', () => {
  for (const name of EASING_NAMES) {
    assert.equal(easingByName(name, 0), 0, name);
    assert.equal(easingByName(name, 1), 1, name);
    assert.equal(easingByName(name, -0.5), 0, name);
    assert.equal(easingByName(name, 1.5), 1, name);
    assert.equal(easingByName(name, Number.NaN), 0, name);
  }
});

test('bezier presets are monotonic and stay inside [0,1]', () => {
  for (const name of Object.keys(BEZIER_EASING_PRESETS) as BezierEasingName[]) {
    const values = scan((t) => easingByName(name, t));
    for (let i = 1; i < values.length; i += 1) {
      assert.ok(values[i] >= values[i - 1] - 1e-9, `${name} not monotonic at ${i}`);
    }
    assert.ok(Math.min(...values) >= 0 && Math.max(...values) <= 1, name);
  }
});

test('bezier presets have their expected character', () => {
  near(easingByName('linear', 0.37), 0.37, 1e-6);
  assert.ok(easingByName('ease-in', 0.5) < 0.5, 'ease-in starts slow');
  assert.ok(easingByName('ease-out', 0.5) > 0.5, 'ease-out starts fast');
  near(easingByName('ease-in-out', 0.5), 0.5, 1e-6);
  assert.ok(easingByName('snappy', 0.25) > easingByName('gentle', 0.25));
  // ease-in / ease-out are mirror images.
  near(easingByName('ease-in', 0.3), 1 - easingByName('ease-out', 0.7), 1e-6);
});

test('bezier presets stay in the bounded-velocity family (no stuck-then-rush)', () => {
  // The stock CSS/easings.net cubic+quint curves peak at 3-6x average
  // velocity and cover up to 83% of travel in the first quarter — the
  // lurch the renderer's sine family removed. Every preset here, including
  // the ones recommendEasing picks by default, must stay bounded while
  // keeping its character and strength ordering.
  for (const name of Object.keys(BEZIER_EASING_PRESETS) as BezierEasingName[]) {
    let peak = 0;
    const n = 2000;
    for (let i = 0; i < n; i += 1) {
      const v = (easingByName(name, (i + 1) / n) - easingByName(name, i / n)) * n;
      peak = Math.max(peak, v);
    }
    assert.ok(peak < 2.25, `${name} peak velocity ${peak.toFixed(2)}x`);
    if (name !== 'linear') {
      const firstQuarter = easingByName(name, 0.25);
      assert.ok(
        firstQuarter > 0.03 && firstQuarter < 0.55,
        `${name} first-quarter travel ${(firstQuarter * 100).toFixed(1)}%`,
      );
    }
  }
  // Strength ordering survives the bound: quint commits harder than cubic,
  // cubic harder than the sine pair; cubic in/out are exact mirrors.
  assert.ok(easingByName('ease-out-quint', 0.5) > easingByName('ease-out-cubic', 0.5));
  assert.ok(easingByName('ease-out-cubic', 0.5) > easingByName('ease-out', 0.5));
  near(easingByName('ease-in-cubic', 0.3), 1 - easingByName('ease-out-cubic', 0.7), 1e-6);
  // In-out variants pass through rest at both ends, so keyframe joins and
  // anticipation/overshoot turnarounds do not spike acceleration.
  for (const name of ['ease-in-out', 'ease-in-out-cubic', 'ease-in-out-quint'] as const) {
    const startSlope = easingByName(name, 0.001) / 0.001;
    const endSlope = (1 - easingByName(name, 0.999)) / 0.001;
    assert.ok(startSlope < 0.05, `${name} start slope ${startSlope.toFixed(3)}`);
    assert.ok(endSlope < 0.05, `${name} end slope ${endSlope.toFixed(3)}`);
  }
  // Every default recommendation is inside the family too.
  for (const intent of ['enter', 'exit', 'move'] as const) {
    for (const energy of [0, 0.5, 0.6]) {
      const name = recommendEasing({ intent, energy });
      assert.ok(name in BEZIER_EASING_PRESETS, `${intent}/${energy} -> ${name}`);
    }
  }
});

test('custom cubic-bezier solves accurately and bounds wild control points', () => {
  const identity = { x1: 0, y1: 0, x2: 1, y2: 1 };
  near(cubicBezierEasing(identity, 0.42), 0.42, 1e-6);
  const wild = { x1: -5, y1: 99, x2: 7, y2: -99 };
  for (const value of scan((t) => cubicBezierEasing(wild, t))) {
    assert.ok(Number.isFinite(value));
    assert.ok(value >= -MAX_EASING_OVERSHOOT && value <= 1 + MAX_EASING_OVERSHOOT);
  }
  assert.equal(cubicBezierEasing(wild, 0), 0);
  assert.equal(cubicBezierEasing(wild, 1), 1);
});

test('back easings overshoot/undershoot within hard bounds', () => {
  const out = easingExtrema('back-out');
  assert.ok(out.overshoot > 0.05 && out.overshoot < 0.15, `overshoot ${out.overshoot}`);
  assert.equal(out.undershoot, 0);
  const into = easingExtrema('back-in');
  assert.ok(into.undershoot > 0.05 && into.undershoot < 0.15);
  assert.equal(into.overshoot, 0);
  const both = easingExtrema('back-in-out');
  assert.ok(both.undershoot > 0 && both.overshoot > 0);
  // Even maximum strength cannot break the bound.
  for (const variant of ['in', 'out', 'in-out'] as const) {
    for (const value of scan((t) => backEasing(t, variant, 999))) {
      assert.ok(value >= -MAX_EASING_OVERSHOOT && value <= 1 + MAX_EASING_OVERSHOOT);
    }
  }
  // Stronger back = more overshoot.
  assert.ok(
    easingExtrema('back-out', { backStrength: 2.5 }).overshoot >
      easingExtrema('back-out', { backStrength: 0.5 }).overshoot,
  );
});

test('elastic easings oscillate around the target within bounds', () => {
  const out = scan((t) => elasticEasing(t, 'out'));
  assert.ok(Math.max(...out) > 1.05, 'elastic-out overshoots');
  assert.ok(Math.min(...out) < 1, 'elastic-out swings back below target');
  const into = scan((t) => elasticEasing(t, 'in'));
  assert.ok(Math.min(...into) < -0.02, 'elastic-in undershoots');
  for (const variant of ['in', 'out', 'in-out'] as const) {
    for (const value of scan((t) => elasticEasing(t, variant, 99, 0.01))) {
      assert.ok(Number.isFinite(value));
      assert.ok(value >= -MAX_EASING_OVERSHOOT && value <= 1 + MAX_EASING_OVERSHOOT);
    }
    near(elasticEasing(0.5, variant), elasticEasing(0.5, variant));
  }
  near(elasticEasing(0.5, 'in-out'), 0.5, 1e-9);
});

test('back/elastic are released from rest, not stock teleport curves', () => {
  // Stock easings.net back-out covered 13.7% of travel in the first
  // 60fps frame of a 0.55s entrance (peak 4.7x at t=0); elastic-out
  // covered 28% (peak 11.3x, 27.5% overshoot), and at clamped option
  // extremes peaked at 63x with a 135% first-frame jump into the hard
  // bound. recommendEasing directs these for high-energy moves, so the
  // spring forms must keep character + option ordering while bounded.
  const frame = 1 / (0.55 * 60);
  const peakVelocity = (fn: (t: number) => number): number => {
    let peak = 0;
    const n = 4000;
    for (let i = 0; i < n; i += 1) {
      peak = Math.max(peak, Math.abs(fn((i + 1) / n) - fn(i / n)) * n);
    }
    return peak;
  };

  // Default character preserved: back ~10% single overshoot, elastic
  // ~17% overshoot swinging back below target, elastic looser than back.
  const backOut = scan((t) => backEasing(t, 'out'), 4000);
  assert.ok(Math.max(...backOut) > 1.08 && Math.max(...backOut) < 1.12);
  const elasticOut = scan((t) => elasticEasing(t, 'out'), 4000);
  assert.ok(Math.max(...elasticOut) > 1.14 && Math.max(...elasticOut) < 1.2);
  const elasticPeakAt = elasticOut.indexOf(Math.max(...elasticOut));
  assert.ok(
    Math.min(...elasticOut.slice(elasticPeakAt)) < 0.995,
    'elastic swings back below target after overshoot',
  );

  // Released from rest: small first frame, bounded peak, exact settle.
  assert.ok(backEasing(frame, 'out') < 0.04, `back first frame ${backEasing(frame, 'out')}`);
  assert.ok(elasticEasing(frame, 'out') < 0.05);
  assert.ok(peakVelocity((t) => backEasing(t, 'out')) < 4);
  assert.ok(peakVelocity((t) => elasticEasing(t, 'out')) < 5.2);
  assert.ok(peakVelocity((t) => backEasing(t, 'in-out')) < 4.6);
  assert.ok(peakVelocity((t) => elasticEasing(t, 'in-out')) < 5.6);
  // Mirrored in variants end with the same bounded step they start with.
  assert.ok(Math.abs(1 - backEasing(1 - frame, 'in')) < 0.04);
  assert.ok(Math.abs(1 - elasticEasing(1 - frame, 'in')) < 0.05);
  near(backEasing(0.3, 'in'), 1 - backEasing(0.7, 'out'), 1e-9);
  near(elasticEasing(0.3, 'in'), 1 - elasticEasing(0.7, 'out'), 1e-9);
  near(backEasing(0.5, 'in-out'), 0.5, 1e-9);

  // Option ordering survives: more strength/amplitude = more overshoot,
  // shorter period = faster (higher peak velocity), extremes bounded.
  assert.ok(
    easingExtrema('elastic-out', { elasticAmplitude: 1.6 }).overshoot >
      easingExtrema('elastic-out', { elasticAmplitude: 1 }).overshoot,
  );
  assert.ok(
    peakVelocity((t) => elasticEasing(t, 'out', 1, 0.15)) >
      peakVelocity((t) => elasticEasing(t, 'out', 1, 0.8)),
  );
  for (const variant of ['in', 'out', 'in-out'] as const) {
    assert.ok(
      peakVelocity((t) => elasticEasing(t, variant, 99, 0.01)) < 7.5,
      `elastic-${variant} extreme peak velocity bounded`,
    );
    assert.ok(Math.abs(elasticEasing(frame, variant, 99, 0.01)) < 0.08);
    assert.ok(peakVelocity((t) => backEasing(t, variant, 999)) < 5.2);
  }
});

test('bounce stays in [0,1], touches the target, and is non-monotonic', () => {
  const out = scan((t) => bounceEasing(t, 'out'));
  assert.ok(Math.min(...out) >= 0 && Math.max(...out) <= 1);
  assert.ok(out.some((v, i) => i > 0 && v < out[i - 1]), 'bounce falls back');
  assert.ok(out.some((v) => v > 0.99 && v < 1), 'bounce nearly settles mid-way');
  near(bounceEasing(0.5, 'in'), 1 - bounceEasing(0.5, 'out'), 1e-9);
  near(bounceEasing(0.5, 'in-out'), 0.5, 1e-9);
  assert.equal(isOvershootingEasing('bounce-out'), false);
  assert.equal(isOvershootingEasing('back-out'), true);
  assert.equal(isOvershootingEasing('elastic-out'), true);
  assert.equal(isOvershootingEasing('ease-out'), false);
});

test('sampleEasing and recommendEasing behave', () => {
  const samples = sampleEasing('ease-out', 5);
  assert.equal(samples.length, 5);
  assert.equal(samples[0], 0);
  assert.equal(samples[4], 1);
  assert.equal(recommendEasing({ intent: 'enter', energy: 0.1 }), 'ease-out-cubic');
  assert.equal(recommendEasing({ intent: 'enter', energy: 0.9 }), 'back-out');
  assert.equal(recommendEasing({ intent: 'exit', energy: 0.9 }), 'back-in');
  assert.equal(recommendEasing({ intent: 'move', energy: 0.5 }), 'ease-in-out-cubic');
  assert.equal(recommendEasing({ intent: 'emphasis', energy: 0.9 }), 'elastic-out');
  assert.equal(
    recommendEasing({ intent: 'emphasis', energy: 0.9, reducedMotion: true }),
    'ease-out',
  );
});

// --- Anticipation / overshoot / settle plan ---------------------------------

test('keyframe plan has ordered phases, anticipation back, overshoot past', () => {
  const plan = planAnticipationOvershoot({
    from: { x: 0, y: 100, opacity: 0 },
    to: { x: 400, y: 100, opacity: 1 },
    startSec: 2,
    durationSec: 1,
    energy: 0.5,
  });
  assert.deepEqual(
    plan.keyframes.map((k) => k.phase),
    ['start', 'anticipation', 'overshoot', 'settle', 'end'],
  );
  const times = plan.keyframes.map((k) => k.timeSec);
  assert.deepEqual(times, [...times].sort((a, b) => a - b));
  assert.equal(plan.startSec, 2);
  assert.equal(plan.endSec, 3);
  const [start, anticipation, overshoot, settle, end] = plan.keyframes;
  assert.equal(start.pose.x, 0);
  assert.ok(anticipation.pose.x < 0, 'pulls back against travel');
  assert.equal(anticipation.pose.opacity, 0, 'fade does not dip');
  assert.ok(overshoot.pose.x > 400, 'passes the target');
  assert.ok(settle.pose.x < 400 && settle.pose.x > 380, 'settles just short');
  assert.equal(end.pose.x, 400);
  assert.equal(end.easingToNext, null);
  assert.ok(plan.anticipation > 0 && plan.anticipation <= 0.25);
  assert.ok(plan.overshoot > 0 && plan.overshoot <= 0.2);
});

test('plan energy scales anticipation/overshoot, caps hold at extremes', () => {
  const calm = planAnticipationOvershoot({ from: { x: 0 }, to: { x: 100 }, durationSec: 1, energy: 0 });
  const punchy = planAnticipationOvershoot({ from: { x: 0 }, to: { x: 100 }, durationSec: 1, energy: 1 });
  assert.ok(punchy.anticipation > calm.anticipation);
  assert.ok(punchy.overshoot > calm.overshoot);
  const capped = planAnticipationOvershoot({
    from: { x: 0 },
    to: { x: 100 },
    durationSec: 1,
    anticipation: 99,
    overshoot: 99,
  });
  assert.equal(capped.anticipation, 0.25);
  assert.equal(capped.overshoot, 0.2);
  // Zero-delta move invents no motion.
  const still = planAnticipationOvershoot({ from: { x: 50 }, to: { x: 50 }, durationSec: 1 });
  assert.ok(still.keyframes.every((k) => k.pose.x === 50));
});

test('sampleKeyframePlan holds outside the window and lands exactly', () => {
  const plan = planAnticipationOvershoot({
    from: { x: 0, rotationDeg: 0 },
    to: { x: 300, rotationDeg: 90 },
    startSec: 1,
    durationSec: 2,
  });
  assert.equal(sampleKeyframePlan(plan, 0).x, 0);
  assert.equal(sampleKeyframePlan(plan, 99).x, 300);
  assert.equal(sampleKeyframePlan(plan, 3).rotationDeg, 90);
  const mid = sampleKeyframePlan(plan, 2);
  assert.ok(mid.x > 0 && mid.x < 360);
  assert.deepEqual(sampleKeyframePlan(plan, 2), sampleKeyframePlan(plan, 2));
  // Sampling at keyframe times reproduces keyframe poses.
  for (const frame of plan.keyframes) {
    near(sampleKeyframePlan(plan, frame.timeSec).x, frame.pose.x, 1e-9);
  }
});

// --- Stagger + beat sync ------------------------------------------------------

test('stagger directions produce the expected start order', () => {
  const items = ['a', 'b', 'c', 'd', 'e'];
  const base = { items, startSec: 1, itemDurationSec: 0.4, intervalSec: 0.1 };
  assert.deepEqual(scheduleStagger({ ...base, direction: 'forward' }).sequence, items);
  assert.deepEqual(
    scheduleStagger({ ...base, direction: 'reverse' }).sequence,
    ['e', 'd', 'c', 'b', 'a'],
  );
  assert.deepEqual(
    scheduleStagger({ ...base, direction: 'center-out' }).sequence,
    ['c', 'b', 'd', 'a', 'e'],
  );
  assert.deepEqual(
    scheduleStagger({ ...base, direction: 'edges-in' }).sequence,
    ['a', 'e', 'b', 'd', 'c'],
  );
  const seeded1 = scheduleStagger({ ...base, direction: 'seeded', seed: 42 });
  const seeded2 = scheduleStagger({ ...base, direction: 'seeded', seed: 42 });
  assert.deepEqual(seeded1.sequence, seeded2.sequence, 'seeded is deterministic');
  assert.deepEqual([...seeded1.sequence].sort(), items);
});

test('stagger entries stay in item order with monotonic sequence starts', () => {
  const schedule = scheduleStagger({
    items: ['a', 'b', 'c'],
    startSec: 0.5,
    itemDurationSec: 0.3,
    intervalSec: 0.2,
    direction: 'reverse',
  });
  assert.deepEqual(schedule.entries.map((e) => e.id), ['a', 'b', 'c']);
  near(schedule.entries[2].startSec, 0.5);
  near(schedule.entries[0].startSec, 0.9);
  near(schedule.endSec, 1.2);
  near(schedule.spanSec, 0.7);
  const byOrder = [...schedule.entries].sort((x, y) => x.order - y.order);
  assert.ok(byOrder.every((e, i) => i === 0 || e.startSec >= byOrder[i - 1].startSec));
  // totalWindowSec derives the interval.
  const fitted = scheduleStagger({ count: 5, itemDurationSec: 0.4, totalWindowSec: 1.2 });
  near(fitted.intervalSec, 0.2);
  near(fitted.endSec, 1.2);
  assert.equal(scheduleStagger({ count: 0 }).entries.length, 0);
});

test('beat sync aligns starts exactly onto narration beats', () => {
  const aligned = scheduleStagger({
    count: 4,
    startSec: 0,
    itemDurationSec: 0.3,
    intervalSec: 0.5,
    beatsSec: [0, 0.5, 1.0, 1.5, 2.0],
  });
  assert.deepEqual(aligned.entries.map((e) => e.startSec), [0, 0.5, 1, 1.5]);
  assert.deepEqual(aligned.entries.map((e) => e.beatSec), [0, 0.5, 1, 1.5]);
  assert.ok(aligned.entries.every((e) => e.shiftedSec === 0));

  // Ideal starts between beats snap to the nearest reachable beat.
  const snapped = scheduleStagger({
    count: 3,
    startSec: 0.1,
    itemDurationSec: 0.3,
    intervalSec: 0.5,
    beatsSec: [0, 0.5, 1.0, 1.5],
    beatSync: 'nearest',
  });
  assert.deepEqual(snapped.entries.map((e) => e.startSec), [0, 0.5, 1]);
  near(snapped.entries[0].shiftedSec, -0.1);

  // 'next' never moves a start earlier.
  const next = scheduleStagger({
    count: 2,
    startSec: 0.1,
    intervalSec: 0.5,
    beatsSec: [0, 0.5, 1.0],
    beatSync: 'next',
    maxBeatShiftSec: 0.6,
  });
  assert.deepEqual(next.entries.map((e) => e.startSec), [0.5, 1]);

  // Beats too far away are ignored; sync off ignores beats entirely.
  const far = scheduleStagger({
    count: 2,
    startSec: 0.25,
    intervalSec: 0.5,
    beatsSec: [0, 0.5, 1.0],
    maxBeatShiftSec: 0.1,
  });
  assert.ok(far.entries.every((e) => e.beatSec === null));
  near(far.entries[0].startSec, 0.25);
  const off = scheduleStagger({
    count: 2,
    intervalSec: 0.5,
    beatsSec: [0, 0.5],
    beatSync: 'none',
  });
  assert.ok(off.entries.every((e) => e.beatSec === null && e.shiftedSec === 0));
});

test('beat snapping honours min gap and never reorders', () => {
  const schedule = scheduleStagger({
    count: 4,
    startSec: 0,
    itemDurationSec: 0.2,
    intervalSec: 0.05,
    beatsSec: [0, 0.5, 1.0],
    beatSync: 'nearest',
    maxBeatShiftSec: 0.3,
    minGapSec: 0.12,
  });
  const starts = schedule.entries.map((e) => e.startSec);
  for (let i = 1; i < starts.length; i += 1) {
    assert.ok(starts[i] - starts[i - 1] >= 0.12 - 1e-9, `gap ${starts}`);
  }
});

test('narrationBeats picks stressed and phrase-start words, merges close beats', () => {
  const beats = narrationBeats([
    { startSec: 0, endSec: 0.3, stress: 0.2 },
    { startSec: 0.35, endSec: 0.6, stress: 0.9 },
    { startSec: 0.65, endSec: 0.9, stress: 0.1 },
    { startSec: 1.6, endSec: 1.9, stress: 0.2 }, // phrase after a pause
    { startSec: 2.0, endSec: 2.3, stress: 0.8 },
  ]);
  assert.deepEqual(beats, [0, 0.35, 1.6, 2.0]);
  // Two stressed words inside minGap merge to the stronger one.
  const merged = narrationBeats(
    [
      { startSec: 0, endSec: 0.1, stress: 0.6 },
      { startSec: 0.12, endSec: 0.2, stress: 0.95 },
      { startSec: 1, endSec: 1.1, stress: 0.9 },
    ],
    { minGapSec: 0.2 },
  );
  assert.deepEqual(merged, [0.12, 1]);
  assert.deepEqual(narrationBeats([]), []);
  // Beats feed straight into the stagger scheduler.
  const schedule = scheduleStagger({
    count: 3,
    intervalSec: 0.8,
    beatsSec: beats,
    maxBeatShiftSec: 0.5,
  });
  assert.ok(schedule.entries.every((e) => e.beatSec !== null));
});

// --- Duration decision --------------------------------------------------------

test('duration grows with distance, shrinks with energy and brisk pacing', () => {
  const distances = [0, 100, 400, 1000, 2000, 4000];
  const durations = distances.map(
    (distancePx) => decideDuration({ distancePx, fps: 0 }).durationSec,
  );
  for (let i = 1; i < durations.length; i += 1) {
    assert.ok(durations[i] >= durations[i - 1], 'monotonic in distance');
  }
  assert.ok(durations[4] > durations[1] * 1.5, 'long travel clearly longer');
  const calm = decideDuration({ distancePx: 800, energy: 0, fps: 0 }).durationSec;
  const punchy = decideDuration({ distancePx: 800, energy: 1, fps: 0 }).durationSec;
  assert.ok(punchy < calm);
  const pacings = (['calm', 'standard', 'brisk', 'urgent'] as const).map(
    (pacing) => decideDuration({ distancePx: 800, pacing, fps: 0 }).durationSec,
  );
  assert.ok(pacings[0] > pacings[1] && pacings[1] > pacings[2] && pacings[2] > pacings[3]);
  // Rotation / scale / complexity each add time.
  const base = decideDuration({ distancePx: 200, fps: 0 }).durationSec;
  assert.ok(decideDuration({ distancePx: 200, rotationDeg: 180, fps: 0 }).durationSec > base);
  assert.ok(decideDuration({ distancePx: 200, scaleRatio: 4, fps: 0 }).durationSec > base);
  assert.ok(decideDuration({ distancePx: 200, complexity: 1, fps: 0 }).durationSec > base);
});

test('duration clamps, frame-snaps, and explains itself', () => {
  const huge = decideDuration({ distancePx: 100000, rotationDeg: 720, pacing: 'calm' });
  assert.ok(huge.durationSec <= 2.4);
  assert.ok(huge.rationale.includes('long-travel'));
  const tiny = decideDuration({ distancePx: 0, energy: 1, pacing: 'urgent', minSec: 0.2 });
  assert.ok(tiny.durationSec >= 0.2);
  const snapped = decideDuration({ distancePx: 777, fps: 30 });
  near(snapped.durationSec * 30, Math.round(snapped.durationSec * 30), 1e-9);
  // Owner: everything 60fps — default snap grid is 60.
  const snapped60 = decideDuration({ distancePx: 777 });
  near(snapped60.durationSec * 60, Math.round(snapped60.durationSec * 60), 1e-9);
  assert.ok(Number.isFinite(decideDuration({ distancePx: Number.NaN }).durationSec));
  const decision = decideDuration({ distancePx: 1500, energy: 0.9, pacing: 'brisk' });
  assert.ok(decision.rationale.includes('high-energy'));
  assert.ok(decision.rationale.includes('brisk-pacing'));
  assert.ok(decision.normalizedDistance > 0.6);
});

// --- Reduced motion -----------------------------------------------------------

test('reduced-motion variant scales amplitude/duration, kills rotation+overshoot', () => {
  const variant = reducedMotionVariant({
    startSec: 1,
    durationSec: 1,
    from: normalizePose({ x: 0, y: 0, scale: 0.5, rotationDeg: -40, opacity: 0 }),
    to: normalizePose({ x: 400, y: 200, scale: 1, rotationDeg: 30, opacity: 1 }),
    easing: 'elastic-out' as EasingName,
  });
  assert.equal(variant.reducedMotion, true);
  assert.equal(variant.removedOvershoot, true);
  assert.equal(variant.easing, 'ease-out');
  near(variant.durationSec, 0.7);
  // Travel kept is 25% of the original, ending exactly on target.
  near(variant.to.x - variant.from.x, 100);
  near(variant.to.y - variant.from.y, 50);
  assert.equal(variant.from.rotationDeg, variant.to.rotationDeg, 'no rotation');
  assert.equal(variant.from.opacity, 0, 'fade preserved');
  assert.equal(variant.to.opacity, 1);
  // Custom scales, and a calm easing is left alone.
  const custom = reducedMotionVariant(
    {
      startSec: 0,
      durationSec: 2,
      from: normalizePose({ x: 0 }),
      to: normalizePose({ x: 100 }),
      easing: 'ease-in-out',
    },
    { amplitudeScale: 0.1, durationScale: 0.5 },
  );
  near(custom.to.x - custom.from.x, 10);
  near(custom.durationSec, 1);
  assert.equal(custom.easing, 'ease-in-out');
  assert.equal(custom.removedOvershoot, false);
});

test('reduced-motion plan damps every keyframe and locks rotation', () => {
  const plan = planAnticipationOvershoot({
    from: { x: 0, rotationDeg: -20 },
    to: { x: 400, rotationDeg: 20 },
    startSec: 0,
    durationSec: 1,
    energy: 1,
  });
  const reduced = reducedMotionPlan(plan);
  near(reduced.durationSec, 0.7);
  assert.ok(reduced.keyframes.every((k) => k.pose.rotationDeg === 20));
  const overshoot = reduced.keyframes.find((k) => k.phase === 'overshoot');
  assert.ok(overshoot && overshoot.pose.x > 400 && overshoot.pose.x < 410);
  const end = reduced.keyframes[reduced.keyframes.length - 1];
  assert.equal(end.pose.x, 400, 'still lands exactly on target');
  near(end.timeSec, 0.7);
  assert.ok(reduced.overshoot < plan.overshoot);
});

// --- Motion-sickness audit ----------------------------------------------------

test('audit passes a gentle move and reports peaks', () => {
  const plan = planAnticipationOvershoot({
    from: { x: 0, y: 0 },
    to: { x: 300, y: 0 },
    durationSec: 1.2,
    energy: 0.3,
  });
  const audit = auditMotionSafety({
    sample: (t) => sampleKeyframePlan(plan, t),
    durationSec: 1.2,
  });
  assert.equal(audit.safe, true);
  assert.deepEqual(audit.violations, []);
  assert.equal(audit.recommendedDurationScale, 1);
  assert.ok(audit.peakVelocityPxPerSec > 250 && audit.peakVelocityPxPerSec < 1200);
  assert.ok(
    audit.peakAccelerationPxPerSec2 < DEFAULT_MOTION_CAPS.maxAccelerationPxPerSec2 / 2,
    'keyframe joins do not spike acceleration',
  );
  assert.ok(audit.sampleCount > 100);
  near(audit.durationSec, 1.2, 1e-9);
});

test('audit flags excessive velocity/acceleration with a fix factor', () => {
  // 1920px in 0.25s with a hard ease: far beyond the caps.
  const audit = auditMotionSafety({
    sample: (t) => ({ x: 1920 * easingByName('ease-in-out-cubic', t / 0.25) }),
    durationSec: 0.25,
  });
  assert.equal(audit.safe, false);
  const kinds = audit.violations.map((v) => v.kind);
  assert.ok(kinds.includes('velocity'));
  assert.ok(kinds.includes('acceleration'));
  for (const violation of audit.violations) {
    assert.ok(violation.severity > 1);
    assert.ok(violation.value > violation.cap);
    assert.ok(violation.segmentCount >= 1);
  }
  assert.ok(audit.recommendedDurationScale > 2);
  // Stretching by the recommended factor really does make it safe.
  const stretched = 0.25 * audit.recommendedDurationScale * 1.05;
  const fixed = auditMotionSafety({
    sample: (t) => ({ x: 1920 * easingByName('ease-in-out-cubic', t / stretched) }),
    durationSec: stretched,
  });
  assert.equal(fixed.safe, true);
});

test('audit catches spin and zoom-rate violations, respects custom caps', () => {
  const spin = auditMotionSafety({
    samples: [
      { timeSec: 0, rotationDeg: 0, scale: 1 },
      { timeSec: 0.5, rotationDeg: 180, scale: 4 },
      { timeSec: 1, rotationDeg: 360, scale: 16 },
    ],
  });
  assert.equal(spin.safe, false);
  const kinds = spin.violations.map((v) => v.kind);
  assert.ok(kinds.includes('angular-velocity'));
  assert.ok(kinds.includes('scale-rate'));
  near(spin.peakAngularVelocityDegPerSec, 360);
  // Generous caps pass the same curve; strict caps fail a mild one.
  assert.equal(
    auditMotionSafety(
      { samples: [{ timeSec: 0, x: 0 }, { timeSec: 1, x: 500 }] },
      { maxVelocityPxPerSec: 10000, maxAccelerationPxPerSec2: 100000 },
    ).safe,
    true,
  );
  const strict = auditMotionSafety(
    { samples: [{ timeSec: 0, x: 0 }, { timeSec: 1, x: 500 }] },
    { maxVelocityPxPerSec: 100 },
  );
  assert.equal(strict.safe, false);
  near(strict.recommendedDurationScale, 5);
  assert.equal(strict.caps.maxAccelerationPxPerSec2, DEFAULT_MOTION_CAPS.maxAccelerationPxPerSec2);
});

test('audit handles degenerate curves and does not mutate input', () => {
  assert.equal(auditMotionSafety({ samples: [] }).safe, true);
  assert.equal(auditMotionSafety({ samples: [{ timeSec: 0, x: 10 }] }).safe, true);
  const samples = [
    { timeSec: 1, x: 100 },
    { timeSec: 0, x: 0 },
    { timeSec: 0, x: 5 },
    { timeSec: Number.NaN, x: 999 },
  ];
  const audit = auditMotionSafety({ samples });
  assert.equal(audit.sampleCount, 2, 'sorted, deduped, invalid dropped');
  assert.equal(samples[0].timeSec, 1, 'input untouched');
  near(audit.peakVelocityPxPerSec, 100);
});
