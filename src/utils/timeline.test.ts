import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createTimelineIndex,
  clampElementBounds,
  computeElementAnimationState,
  evaluateEasing,
  formatTimecode,
  getCanvasDimensions,
  getSceneAtTime,
  getSceneStartTime,
  getTotalDuration,
  layerTimelineInfo,
  reorderItems,
  sampleEasingCurve,
  snapPosition,
  spinLoopAngleDeg,
  typewriterGraphemes,
  typewriterVisibleLength,
} from './timeline';
import type { MotionEasing, Scene } from '../types/studio';

const sampleScenes: Scene[] = [
  {
    id: 's1',
    title: 'Intro',
    duration: 3,
    backgroundType: 'solid',
    backgroundColor: '#111',
    transition: 'fade',
    caption: 'Hello',
    elements: [],
  },
  {
    id: 's2',
    title: 'Demo',
    duration: 4.5,
    backgroundType: 'solid',
    backgroundColor: '#222',
    transition: 'slide',
    caption: 'Demo',
    elements: [],
  },
  {
    id: 's3',
    title: 'CTA',
    duration: 2.5,
    backgroundType: 'solid',
    backgroundColor: '#333',
    transition: 'zoom',
    caption: 'Try now',
    elements: [],
  },
];

test('getTotalDuration sums scene durations accurately', () => {
  assert.equal(getTotalDuration(sampleScenes), 10);
});

test('getSceneAtTime resolves active scene, local time, and progress', () => {
  const first = getSceneAtTime(sampleScenes, 1.5);
  assert.equal(first?.sceneIndex, 0);
  assert.equal(first?.localTime, 1.5);
  assert.equal(first?.progress, 0.5);

  const second = getSceneAtTime(sampleScenes, 5.25);
  assert.equal(second?.sceneIndex, 1);
  assert.equal(second?.localTime, 2.25);

  const end = getSceneAtTime(sampleScenes, 99);
  assert.equal(end?.sceneIndex, 2);
  assert.equal(end?.progress, 1);
});

test('getSceneStartTime computes cumulative offsets', () => {
  assert.equal(getSceneStartTime(sampleScenes, 0), 0);
  assert.equal(getSceneStartTime(sampleScenes, 1), 3);
  assert.equal(getSceneStartTime(sampleScenes, 2), 7.5);
});

test('reorderItems moves scenes immutably without mutating original array', () => {
  const ids = ['a', 'b', 'c', 'd'];
  const moved = reorderItems(ids, 0, 2);
  assert.deepEqual(moved, ['b', 'c', 'a', 'd']);
  assert.deepEqual(ids, ['a', 'b', 'c', 'd']);
});

test('formatTimecode formats minutes, seconds, and tenths consistently', () => {
  assert.equal(formatTimecode(0), '00:00.0');
  assert.equal(formatTimecode(12.46), '00:12.4');
  assert.equal(formatTimecode(75.8), '01:15.8');
});

test('computeElementAnimationState supports entrance, continuous loop, and exit motions', () => {
  const beforeDelay = computeElementAnimationState(
    { animation: 'slide-up', delay: 0.5, opacity: 1, text: 'Hello' },
    0.2,
    4
  );
  assert.equal(beforeDelay.opacity, 0);

  const afterEntrance = computeElementAnimationState(
    { animation: 'slide-up', delay: 0.2, animDuration: 0.5, opacity: 0.9, text: 'Hello' },
    1.5,
    4
  );
  assert.equal(afterEntrance.opacity, 0.9);
  assert.equal(afterEntrance.translateY, 0);

  const floating = computeElementAnimationState(
    { animation: 'none', delay: 0, opacity: 1, loopAnimation: 'float', loopSpeed: 1 },
    0.35,
    4
  );
  assert.notEqual(floating.translateY, 0);

  const spinning = computeElementAnimationState(
    { animation: 'none', delay: 0, opacity: 1, loopAnimation: 'spin-slow', loopSpeed: 1 },
    1.0,
    4
  );
  // Spin-up lag: at 1s the wheel has turned 26.4deg, not the
  // old full-speed-from-frame-one 48deg.
  assert.ok(spinning.rotationDelta > 20 && spinning.rotationDelta < 32,
    `spin-up angle at 1s: ${spinning.rotationDelta}`);

  const exiting = computeElementAnimationState(
    { animation: 'none', delay: 0, opacity: 1, exitAnimation: 'fade-out' },
    3.9,
    4
  );
  assert.ok(exiting.opacity < 0.4);
});

test('evaluateEasing and sampleEasingCurve compute distinct professional motion curves', () => {
  const allEasings: MotionEasing[] = [
    'ease-in',
    'ease-out',
    'ease-in-out',
    'elastic',
    'bounce',
    'spring',
    'linear',
  ];

  for (const easing of allEasings) {
    assert.equal(evaluateEasing(easing, 0), 0, `${easing} should start at 0`);
    assert.equal(evaluateEasing(easing, 1), 1, `${easing} should end at 1`);
    const samples = sampleEasingCurve(easing, 20);
    assert.equal(samples.length, 21);
    assert.equal(samples[0].y, 0);
    assert.equal(samples[samples.length - 1].y, 1);
  }

  // Ease In lags linear at midpoint; Ease Out leads linear at midpoint
  assert.ok(evaluateEasing('ease-in', 0.5) < 0.35);
  assert.ok(evaluateEasing('ease-out', 0.5) > 0.65);
  // No stuck-then-rush: the old quart/expo/quint family peaked
  // at 4-5x average velocity with ~1% travel in the first
  // quarter. Sine family peaks ~1.57x and is already moving.
  for (const easing of ['ease-in', 'ease-out', 'ease-in-out'] as const) {
    let peak = 0;
    for (let i = 0; i < 600; i++) {
      peak = Math.max(peak, (evaluateEasing(easing, (i + 1) / 600) - evaluateEasing(easing, i / 600)) * 600);
    }
    // ease-in peaks ~1.79x mid-entrance by design: it trades a
    // slightly higher mid peak for landing at rest (below).
    assert.ok(peak < (easing === 'ease-in' ? 1.85 : easing === 'ease-out' ? 1.7 : 1.65), `${easing} peak velocity ${peak} should stay gentle`);
    assert.ok(evaluateEasing(easing, 0.25) > 0.05, `${easing} should be moving by the first quarter`);
    assert.ok(evaluateEasing(easing, 0.75) < 0.97, `${easing} should not be finished by the third quarter`);
  }
  // Ease-in lands at rest: sine-in velocity was maximal at
  // t=1, travelling 4.76% of the entrance in its last 60fps
  // frame (0.55s entrance) before stopping dead. The warped
  // curve keeps the back-loaded character (midpoint above)
  // with first/last-frame travel under 1%.
  const frame = 1 / 33;
  // Ease-out departs gently: sine-out velocity was maximal at
  // t=0, travelling 4.76% of the entrance in its first 60fps
  // frame — a visible layer held flat teleported to full
  // speed. The quintic keeps 70%-by-midpoint character with
  // first-frame travel ~2.1% and lands at rest.
  assert.ok(evaluateEasing('ease-out', frame) < 0.025, 'ease-out departs gently, no velocity teleport');
  assert.ok(1 - evaluateEasing('ease-out', 1 - frame) < 0.01, 'ease-out lands at rest');
  assert.ok(evaluateEasing('ease-in', frame) < 0.01, 'ease-in departs from rest');
  assert.ok(1 - evaluateEasing('ease-in', 1 - frame) < 0.01, 'ease-in lands at rest, no full-speed stop');
  assert.equal(evaluateEasing('linear', 0.5), 0.5);

  // Elastic & Spring intentionally overshoot 1.0 before settling
  const elasticMax = Math.max(...sampleEasingCurve('elastic', 40).map((p) => p.y));
  const springMax = Math.max(...sampleEasingCurve('spring', 40).map((p) => p.y));
  assert.ok(elasticMax > 1.05, 'elastic curve should overshoot 1.0');
  assert.ok(springMax > 1.05, 'spring curve should overshoot 1.0');
  // Elastic is directed by PulseCut (overshoot >= 0.1 plans),
  // not only hand-picked, so it must be released from rest
  // like spring: the stock curve peaked at 15.4x average
  // velocity, travelled 35% in the first 60fps frame of a
  // 0.55s entrance and overshot 37%. Bounded now, but still
  // visibly more playful than spring.
  assert.ok(elasticMax < 1.2, `elastic overshoot ${elasticMax} should stay bounded`);
  assert.ok(elasticMax > springMax + 0.05, 'elastic should stay looser than spring');
  let elasticPeak = 0;
  for (let i = 0; i < 600; i++) {
    elasticPeak = Math.max(elasticPeak, (evaluateEasing('elastic', (i + 1) / 600) - evaluateEasing('elastic', i / 600)) * 600);
  }
  assert.ok(elasticPeak < 5.2, `elastic peak velocity ${elasticPeak} should not teleport`);
  assert.ok(evaluateEasing('elastic', 1 / 33) < 0.06, 'elastic first 60fps frame should leave from rest');
  const elasticMinAfterPeak = Math.min(...sampleEasingCurve('elastic', 200).slice(80).map((p) => p.y));
  assert.ok(elasticMinAfterPeak > 0.96 && elasticMinAfterPeak < 1, 'elastic should dip slightly under before settling');

  // Bounce rebounds smoothly within [0, 1]
  const bounceSamples = sampleEasingCurve('bounce', 40).map((p) => p.y);
  assert.ok(bounceSamples.every((y) => y >= 0 && y <= 1.0001));
  const hasReboundDip = bounceSamples.some(
    (y, idx) => idx > 2 && idx < bounceSamples.length - 1 && y < bounceSamples[idx - 1]
  );
  assert.ok(hasReboundDip, 'bounce curve should rebound after initial impact');

  // Element animation state responds to selected easing while keeping opacity clamped
  const easeInSlide = computeElementAnimationState(
    { animation: 'slide-up', easing: 'ease-in', delay: 0, animDuration: 1, opacity: 1 },
    0.5,
    4
  );
  const easeOutSlide = computeElementAnimationState(
    { animation: 'slide-up', easing: 'ease-out', delay: 0, animDuration: 1, opacity: 1 },
    0.5,
    4
  );
  assert.ok(
    easeInSlide.translateY > easeOutSlide.translateY,
    'ease-in should remain further from resting Y at midpoint than ease-out'
  );

  const elasticZoom = computeElementAnimationState(
    { animation: 'zoom-in', easing: 'elastic', delay: 0, animDuration: 1, opacity: 1 },
    0.4,
    4
  );
  assert.ok(elasticZoom.scale > 1.0, 'elastic zoom-in should overshoot scale 1.0');
  assert.ok(elasticZoom.opacity >= 0 && elasticZoom.opacity <= 1, 'opacity must remain clamped');
});

test('snapPosition magnetically centers elements within threshold and clamps bounds', () => {
  const snapped = snapPosition(29.5, 41, 40, 18);
  assert.equal(snapped.snappedX, true);
  assert.equal(snapped.x, 30);
  assert.equal(snapped.snappedY, true);
  assert.equal(snapped.y, 41);

  const clamped = clampElementBounds(-10, 95, 50, 20);
  assert.equal(clamped.x, 0);
  assert.equal(clamped.y, 80);
});

test('getCanvasDimensions produces exact social export resolutions', () => {
  assert.deepEqual(getCanvasDimensions('9:16', '1080p'), { width: 1080, height: 1920 });
  assert.deepEqual(getCanvasDimensions('16:9', '720p'), { width: 1280, height: 720 });
  assert.deepEqual(getCanvasDimensions('1:1', '1080p'), { width: 1080, height: 1080 });
  assert.deepEqual(getCanvasDimensions('4:5', '1080p'), { width: 1080, height: 1350 });
});

test('indexed lookup matches original timeline at boundaries and interior samples', () => {
  const scenes = Array.from({length: 1000}, (_, i) => ({...sampleScenes[i % sampleScenes.length], id: `long-${i}`, duration: (i % 17 + 1) / 10}));
  const index = createTimelineIndex(scenes);
  assert.equal(index.total, getTotalDuration(scenes));
  for (let i = 0; i < scenes.length; i++) {
    const start = getSceneStartTime(scenes, i);
    assert.equal(index.start(i), start);
    for (const t of [start - 0.000001, start, start + 0.01]) assert.deepEqual(index.at(t), getSceneAtTime(scenes,t));
  }
  assert.deepEqual(index.at(index.total),getSceneAtTime(scenes,index.total));
  assert.equal(createTimelineIndex([]).at(0),null);
});
test('new index reflects scene reorder and duration changes', () => {
  const changed = [{...sampleScenes[1], duration: 12}, sampleScenes[0]];
  const index = createTimelineIndex(changed);
  assert.equal(index.start(1), 12);
  assert.deepEqual(index.at(12), getSceneAtTime(changed,12));
});

test('timeline handles invalid timestamps and exact boundaries consistently',()=>{
 const index=createTimelineIndex(sampleScenes);
 assert.equal(index.at(NaN)?.sceneIndex,0);
 assert.equal(index.at(-Infinity)?.localTime,0);
 assert.equal(index.at(Infinity)?.progress,1);
 assert.equal(index.at(3)?.sceneIndex,1);
 assert.equal(index.at(3)?.localTime,0);
 assert.equal(index.at(7.5)?.sceneIndex,2);
 assert.equal(index.at(10)?.localTime,2.5);
});

test('ease-out is monotonic front-loaded with exact endpoints and small continuous 60fps steps', () => {
  assert.equal(evaluateEasing('ease-out', 0), 0);
  assert.equal(evaluateEasing('ease-out', 1), 1);
  assert.equal(evaluateEasing('ease-out', -0.5), 0);
  assert.equal(evaluateEasing('ease-out', 1.5), 1);
  // Arrives early, settles gently, but no first-frame jump:
  // quarter travel ~0.31, midpoint 0.70 (expo was 0.66 in the
  // first quarter with a 4.2x velocity spike on frame one;
  // plain sine-out departed at max velocity, 4.76% of travel
  // in the first frame).
  assert.ok(evaluateEasing('ease-out', 0.25) > 0.28 && evaluateEasing('ease-out', 0.25) < 0.45);
  assert.ok(Math.abs(evaluateEasing('ease-out', 0.5) - 0.7) < 1e-9);
  assert.ok(evaluateEasing('ease-out', 1) - evaluateEasing('ease-out', 0.9) < 0.03);
  const frames = 33; // 0.55s entrance at 60fps
  let prev = 0;
  let firstStep = 0;
  let maxStep = 0;
  let prevStep = 0;
  let shrinking = false;
  for (let f = 1; f <= frames; f++) {
    const y = evaluateEasing('ease-out', f / frames);
    const step = y - prev;
    assert.ok(y >= prev, 'ease-out must be monotonic');
    assert.ok(step < 0.055, `per-frame step ${step} too large`);
    // Steps rise gently from rest to one early peak, then
    // shrink to the settle — never a second acceleration.
    if (step < prevStep - 1e-9) shrinking = true;
    assert.ok(!shrinking || step <= prevStep + 1e-9, 'steps must not re-accelerate after the peak');
    if (f === 1) firstStep = step;
    maxStep = Math.max(maxStep, step);
    prev = y;
    prevStep = step;
  }
  assert.ok(firstStep < maxStep * 0.6, `first step ${firstStep} should depart well under peak step ${maxStep}`);
  assert.equal(prev, 1);
});

test('spring overshoot is a soft ~5% settle, not a cartoon bounce', () => {
  assert.equal(evaluateEasing('spring', 0), 0);
  assert.equal(evaluateEasing('spring', 1), 1);
  const peak = Math.max(...sampleEasingCurve('spring', 400).map((p) => p.y));
  assert.ok(peak > 1.04 && peak < 1.065, `spring peak ${peak} outside 4-6.5% overshoot`);
  assert.ok(Math.abs(evaluateEasing('spring', 0.95) - 1) < 0.012, 'spring should be settled by 95%');
  // Released from rest: easeOutBack started at 4.2x average
  // velocity with 75% travel in the first quarter.
  let peakVel = 0;
  for (let f = 0; f < 600; f++) peakVel = Math.max(peakVel, Math.abs((evaluateEasing('spring', (f + 1) / 600) - evaluateEasing('spring', f / 600)) * 600));
  assert.ok(peakVel < 3.1, `spring peak velocity ${peakVel}`);
  assert.ok(evaluateEasing('spring', 0.25) < 0.65, 'no first-quarter teleport');
  const frames = 33;
  let prev = 0;
  for (let f = 1; f <= frames; f++) {
    const y = evaluateEasing('spring', f / frames);
    assert.ok(Math.abs(y - prev) < 0.13, 'spring per-frame step too large at 60fps');
    prev = y;
  }
});

test('entrances are refined: pop starts near 0.95, slides travel less, alpha has no cap kink', () => {
  const pop = { animation: 'pop' as const, delay: 0, animDuration: 0.55, opacity: 1 };
  assert.equal(computeElementAnimationState({ ...pop, delay: 0.5 }, 0, 4).scale, 0.95);
  let prev = computeElementAnimationState(pop, 0, 4);
  let peakScale = 0;
  for (let f = 1; f <= 33; f++) {
    const state = computeElementAnimationState(pop, f / 60, 4);
    assert.ok(Math.abs(state.opacity - prev.opacity) < 0.13, 'pop opacity step too large');
    assert.ok(Math.abs(state.scale - prev.scale) < 0.025, 'pop scale step too large');
    peakScale = Math.max(peakScale, state.scale);
    prev = state;
  }
  assert.ok(peakScale > 1 && peakScale < 1.02, `pop peak scale ${peakScale} should barely overshoot`);
  assert.equal(prev.opacity, 1);
  assert.equal(prev.scale, 1);

  const slideStart = computeElementAnimationState(
    { animation: 'slide-up', delay: 0, animDuration: 0.55, opacity: 1 }, 1 / 60, 4);
  assert.ok(slideStart.translateY > 12 && slideStart.translateY <= 18,
    'slide-up entrance travel is visible (18px family, owner: 8px read as no entrance)');
  const blurStart = computeElementAnimationState(
    { animation: 'blur-in', delay: 0.5, opacity: 1 }, 0, 4);
  assert.equal(blurStart.blurPx, 6);
});

test('exit accelerates away instead of replaying the entrance curve', () => {
  const el = { animation: 'none' as const, delay: 0, opacity: 1, exitAnimation: 'slide-down-out' as const };
  const at = (t: number) => computeElementAnimationState(el, t, 4);
  // Exit window is the final 0.45s: sample its three thirds.
  const y0 = at(3.55).translateY, y1 = at(3.7).translateY, y2 = at(3.85).translateY, y3 = at(4).translateY;
  assert.ok(y1 - y0 < y2 - y1 && y2 - y1 < y3 - y2, 'exit movement must accelerate');
  assert.ok(y3 - y2 > 3 * (y1 - y0), 'exit should gather speed as it leaves');
  const o0 = at(3.55).opacity, o1 = at(3.7).opacity, o2 = at(3.85).opacity, o3 = at(4).opacity;
  // Fade is sine in-out: gentle at both ends, half gone at the
  // midpoint — the old pow fade dropped 39% in the last quarter,
  // a vanish in the final frames instead of a leave.
  assert.ok(Math.abs(o1 - o2 - (o0 - o1) - (o2 - o3)) < 0.2, 'exit fade thirds sane');
  assert.ok(o2 - o3 < 0.3, `last-third fade drop ${o2 - o3} too abrupt`);
  assert.ok(Math.abs(at(3.775).opacity - 0.5) < 0.03, 'exit fade half gone at midpoint');
  assert.equal(o3, 0);
  // 60fps grid: no per-frame opacity/position jump in the exit.
  let prev = at(3.55);
  for (let f = 1; f <= 27; f++) {
    const cur = at(3.55 + f / 60);
    assert.ok(Math.abs(cur.opacity - prev.opacity) < 0.06, `exit opacity jump frame ${f}`);
    assert.ok(Math.abs(cur.translateY - prev.translateY) < 1.2, `exit position jump frame ${f}`);
    prev = cur;
  }
});

test('owner verdict: exit travel never exceeds the entrance family', () => {
  // Entrances were calmed (slide 8/10px, zoom from 0.94) but exits
  // still slid 20/24px and zoomed to 0.82 — a forced gesture at
  // every scene end. The leave must be no bigger than the arrival.
  const end = (exitAnimation: 'slide-down-out' | 'slide-right-out' | 'zoom-out') =>
    computeElementAnimationState(
      { animation: 'none' as const, delay: 0, opacity: 1, exitAnimation }, 4, 4);
  assert.ok(Math.abs(end('slide-down-out').translateY) <= 18,
    `slide-down-out travel ${end('slide-down-out').translateY}px`);
  assert.ok(Math.abs(end('slide-right-out').translateX) <= 24,
    `slide-right-out travel ${end('slide-right-out').translateX}px`);
  assert.ok(end('zoom-out').scale >= 0.94,
    `zoom-out scale ${end('zoom-out').scale}`);
});

test('typewriter types at a constant rate and finishes before the exit with a hold', () => {
  const text = 'x'.repeat(60);
  // Long scene: desired duration (1.6s cap) fits, rate is steady —
  // quarters of time type quarters of the text, no rush-then-crawl.
  const roomy = { animation: 'typewriter' as const, delay: 0, opacity: 1, text };
  const q = [0.4, 0.8, 1.2, 1.6].map(t =>
    computeElementAnimationState(roomy, t, 6).visibleTextLength ?? 0);
  assert.ok(Math.abs(q[0] - 15) <= 1 && Math.abs(q[1] - 30) <= 1
    && Math.abs(q[2] - 45) <= 1 && q[3] === 60, `typewriter quarters ${q}`);
  // Tight scene: cue at 1s in a 2s scene with a fade exit. The old
  // fixed 1.6s was still typing at the cut; now the full line is
  // readable before the exit window (starts 1.55s) even begins.
  const tight = { ...roomy, delay: 1, exitAnimation: 'fade-out' as const };
  assert.equal(computeElementAnimationState(tight, 1.54, 2).visibleTextLength, 60,
    'full line must land before the exit');
  assert.equal(computeElementAnimationState(tight, 1.54, 2).opacity, 1,
    'landed line holds at full opacity before exit');
});

test('late-cued entrance lands before the exit instead of fighting it', () => {
  // Cue at 1.2s in a 2s scene, 0.55s slide-up, slide-down exit
  // from 1.55s: the entrance used to still be sliding up while
  // the exit slid it down — peak opacity 0.907, never fully
  // arrived, translateY reversing mid-flight.
  const el = { animation: 'slide-up' as const, delay: 1.2, animDuration: 0.55,
    opacity: 1, exitAnimation: 'slide-down-out' as const };
  let peak = 0;
  for (let f = 0; f <= 120; f++) {
    peak = Math.max(peak, computeElementAnimationState(el, f / 60, 2).opacity);
  }
  assert.equal(peak, 1, `layer must fully arrive, peak ${peak}`);
  // Landed and holding at full opacity, at rest, before the exit.
  const landed = computeElementAnimationState(el, 1.5, 2);
  assert.equal(landed.opacity, 1, 'holds at full opacity before exit');
  assert.ok(Math.abs(landed.translateY) < 1e-9, `at rest before exit: ${landed.translateY}`);
  // No direction reversal: translateY falls monotonically to 0
  // through the entrance/hold, then only rises in the exit.
  let prev = Infinity;
  for (let f = 73; f <= 93; f++) {
    const y = computeElementAnimationState(el, f / 60, 2).translateY;
    assert.ok(y <= prev + 1e-9, `translateY reversed at frame ${f}: ${prev} -> ${y}`);
    prev = y;
  }
  // Roomy scene: authored entrance duration untouched.
  const roomy = { ...el, delay: 0.4 };
  assert.ok(computeElementAnimationState(roomy, 0.4 + 0.55, 4).opacity === 1);
  assert.ok(computeElementAnimationState(roomy, 0.4 + 0.3, 4).opacity < 1,
    'roomy entrance must not be compressed');
});

test('layer typewriter reveals whole graphemes, never broken clusters', () => {
  // Bengali conjunct + vowel sign, Devanagari cluster, emoji
  // surrogate pair, combining accent: every reveal step must land
  // on a grapheme boundary (the old code-unit ceil sliced through
  // all of these — "ক্", "ক্ষম", a lone emoji half).
  for (const text of ['ক্ষমা', 'কীভাবে', 'नमस्ते', 'a😀b', 'éclair']) {
    const parts = typewriterGraphemes(text);
    const boundaries = new Set([0]);
    let acc = 0;
    for (const part of parts) { acc += part.length; boundaries.add(acc); }
    for (let step = 0; step <= 20; step++) {
      const length = typewriterVisibleLength(text, step / 20);
      assert.ok(boundaries.has(length),
        `${text} progress ${step / 20} revealed ${length} code units, not a grapheme boundary`);
    }
    assert.equal(typewriterVisibleLength(text, 0), 0);
    assert.equal(typewriterVisibleLength(text, 1), text.length);
  }
  // End to end: at no 60fps frame of a Bengali line does the
  // sliced display text end mid-cluster.
  const text = 'ক্ষমা করে দাও';
  const el = { animation: 'typewriter' as const, delay: 0, opacity: 1, text };
  const boundaries = new Set([0]);
  let acc = 0;
  for (const part of typewriterGraphemes(text)) { acc += part.length; boundaries.add(acc); }
  for (let frame = 0; frame <= 180; frame++) {
    const length = computeElementAnimationState(el, frame / 60, 4).visibleTextLength ?? 0;
    assert.ok(boundaries.has(length),
      `frame ${frame} shows "${text.slice(0, length)}" — broken cluster`);
  }
  assert.equal(computeElementAnimationState(el, 3.9, 4).visibleTextLength, text.length,
    'full line lands complete');
});

test('GSAP timeline drives layer in/out: labels, seek determinism both directions', () => {
  const el = { animation: 'slide-up' as const, delay: 0.4, animDuration: 0.6, opacity: 1, exitAnimation: 'slide-down-out' as const };
  const info = layerTimelineInfo(el, 4);
  assert.equal(info.labels.in, 0.4);
  assert.equal(info.labels.out, 3.55);
  assert.ok(info.duration >= 4 - 1e-9);
  const mid = computeElementAnimationState(el, 0.7, 4);
  assert.ok(mid.translateY > 0 && mid.translateY < 18 && mid.opacity > 0 && mid.opacity < 1);
  // Seek to the end, then back: cached GSAP timeline must reproduce
  // the exact same frame (preview scrub == export frame).
  const end = computeElementAnimationState(el, 4, 4);
  assert.equal(end.opacity, 0);
  assert.deepEqual(computeElementAnimationState(el, 0.7, 4), mid);
  assert.deepEqual(computeElementAnimationState(el, 2, 4),
    { opacity: 1, translateX: 0, translateY: 0, scale: 1, rotationDelta: 0, blurPx: 0, visibleTextLength: undefined });
});

test('loop motion is enveloped to the hold: silent during entrance and exit, alive between', () => {
  const base = { animation: 'slide-up' as const, delay: 0.3, animDuration: 0.6, opacity: 1,
    exitAnimation: 'slide-down-out' as const, exitDuration: 0.6 };
  const withLoop = { ...base, loopAnimation: 'float' as const, loopSpeed: 1 };
  const diff = (t: number) => computeElementAnimationState(withLoop, t, 4).translateY
    - computeElementAnimationState(base, t, 4).translateY;
  // Entrance first half: the slide-in owns the layer, no float fight.
  assert.ok(Math.abs(diff(0.45)) < 0.01, `loop leaked into entrance: ${diff(0.45)}`);
  // Hold: the loop breathes at real amplitude somewhere in the middle.
  const holdMax = Math.max(...[1.2, 1.5, 1.8, 2.1, 2.4, 2.7, 3.0].map(t => Math.abs(diff(t))));
  assert.ok(holdMax > 4, `loop dead in hold: max ${holdMax}`);
  // Exit end: loop fully gone, the exit slide owns the layer.
  assert.ok(Math.abs(diff(3.95)) < 0.01, `loop fought the exit: ${diff(3.95)}`);
  // Envelope is smooth on the 60fps grid: no per-frame jump anywhere.
  let prev = diff(0.3);
  for (let f = 1; f <= 222; f++) {
    const d = diff(0.3 + f / 60);
    assert.ok(Math.abs(d - prev) < 1.2, `loop envelope jump at frame ${f}: ${prev} -> ${d}`);
    prev = d;
  }
});

test('loop onset never teleports: neutral at the delay, spin-up from rest', () => {
  // With animation 'none' the loop envelope used to be fully
  // open at the delay frame, so each loop jumped straight to
  // its hashed phase offset (float 9px, bob 11px, spin up to
  // ~301deg for a worst-case id). Every loop must now start
  // exactly neutral at its delay and grow smoothly.
  const loops = ['float', 'pulse', 'bob', 'sway', 'spin-slow', 'heartbeat', 'shimmer'] as const;
  for (const loopAnimation of loops) {
    const el = { id: 'hero', animation: 'none' as const, delay: 1, opacity: 1, loopAnimation, loopSpeed: 1 };
    const atDelay = computeElementAnimationState(el, 1, 6);
    assert.equal(atDelay.translateX, 0, `${loopAnimation} x at delay`);
    assert.equal(atDelay.translateY, 0, `${loopAnimation} y at delay`);
    assert.equal(atDelay.scale, 1, `${loopAnimation} scale at delay`);
    assert.equal(atDelay.rotationDelta, 0, `${loopAnimation} rotation at delay`);
    assert.equal(atDelay.opacity, 1, `${loopAnimation} opacity at delay`);
    // First 60fps frame after the delay: a step, not a jump.
    const first = computeElementAnimationState(el, 1 + 1 / 60, 6);
    assert.ok(Math.abs(first.translateY) < 0.5, `${loopAnimation} first-frame y ${first.translateY}`);
    assert.ok(Math.abs(first.scale - 1) < 0.01, `${loopAnimation} first-frame scale ${first.scale}`);
    assert.ok(Math.abs(first.rotationDelta) < 0.5, `${loopAnimation} first-frame rotation ${first.rotationDelta}`);
    // Alive later: the onset ramp must not kill the loop.
    let alive = 0;
    for (let f = 0; f <= 180; f++) {
      const s = computeElementAnimationState(el, 2 + f / 60, 6);
      alive = Math.max(alive, Math.abs(s.translateY), Math.abs(s.scale - 1) * 100,
        Math.abs(s.rotationDelta), Math.abs(1 - s.opacity) * 100);
    }
    assert.ok(alive > 1, `${loopAnimation} dead after onset: ${alive}`);
  }
  // Spin helper invariants: rest at 0, monotone, steady rate
  // exactly 48*speed deg/s after the ramp, half-ramp lag.
  assert.equal(spinLoopAngleDeg(0), 0);
  assert.equal(spinLoopAngleDeg(-1), 0);
  assert.ok(spinLoopAngleDeg(1 / 60) < 0.01, `first-frame spin ${spinLoopAngleDeg(1 / 60)}`);
  const steady = spinLoopAngleDeg(3) - spinLoopAngleDeg(2);
  assert.ok(Math.abs(steady - 48) < 1e-9, `steady spin rate ${steady}`);
  assert.ok(Math.abs(spinLoopAngleDeg(2) - 48 * (2 - 0.45)) < 1e-9, 'half-ramp lag');
  assert.ok(Math.abs((spinLoopAngleDeg(3, 2) - spinLoopAngleDeg(2, 2)) - 96) < 1e-9, 'speed doubles rate');
  let prev = 0;
  for (let f = 1; f <= 360; f++) {
    const a = spinLoopAngleDeg(f / 60);
    assert.ok(a >= prev && a - prev <= 48 / 60 + 1e-9, `spin step frame ${f}: ${prev} -> ${a}`);
    prev = a;
  }
  // Wiring: directed state uses the same spin-up angle.
  const wired = computeElementAnimationState(
    { id: 'hero', animation: 'pop', delay: 0.5, animDuration: 0.55, opacity: 1, loopAnimation: 'spin-slow', loopSpeed: 1 },
    2.5, 6);
  assert.ok(Math.abs(wired.rotationDelta - spinLoopAngleDeg(2)) < 1e-9,
    `wired spin ${wired.rotationDelta} vs helper ${spinLoopAngleDeg(2)}`);
});

test('owner verdict: loop amplitude is a breath, not a forced gesture', () => {
  // Float was ±9px, bob 11px, sway 2.8deg, heartbeat +7% —
  // every living layer heaved. Measure each loop's peak over
  // the hold on the 60fps grid and cap it at the calm scale.
  const peak = (loopAnimation: 'float' | 'bob' | 'sway' | 'pulse' | 'heartbeat') => {
    let y = 0, rot = 0, scale = 1;
    for (let f = 0; f <= 360; f++) {
      const s = computeElementAnimationState(
        { id: 'hero', animation: 'none' as const, delay: 0, opacity: 1, loopAnimation, loopSpeed: 1 },
        1 + f / 60, 8);
      y = Math.max(y, Math.abs(s.translateY));
      rot = Math.max(rot, Math.abs(s.rotationDelta));
      scale = Math.max(scale, s.scale);
    }
    return { y, rot, scale };
  };
  assert.ok(peak('float').y <= 5.01 && peak('float').y > 3, `float ${peak('float').y}px`);
  assert.ok(peak('bob').y <= 6.01 && peak('bob').y > 3, `bob ${peak('bob').y}px`);
  assert.ok(peak('sway').rot <= 1.61 && peak('sway').rot > 0.8, `sway ${peak('sway').rot}deg`);
  assert.ok(peak('pulse').scale <= 1.021, `pulse ${peak('pulse').scale}`);
  assert.ok(peak('heartbeat').scale <= 1.041 && peak('heartbeat').scale > 1.01,
    `heartbeat ${peak('heartbeat').scale}`);
});

test('owner verdict: scale, heartbeat and shimmer vary per object, not identical every scene', () => {
  // Slides already travelled a hashed distance, but pop/zoom
  // start scale, zoom-out end scale, heartbeat and shimmer ran
  // the identical curve in every scene (owner 2026-12-24:
  // motion same in every scene). Same cast, different layer
  // ids must gesture measurably differently; no id is exact.
  const ids = ['boat', 'lighthouse', 'market', 'forest', 'train', 'village'];
  const popStarts = ids.map(id => computeElementAnimationState(
    { id, animation: 'pop' as const, delay: 0.5, opacity: 1 }, 0, 4).scale);
  assert.ok(new Set(popStarts.map(s => s.toFixed(4))).size >= 4,
    `pop start scales identical: ${popStarts}`);
  assert.ok(popStarts.every(s => s > 0.95 && s <= 0.962),
    `pop start scales out of calm range: ${popStarts}`);
  assert.equal(computeElementAnimationState(
    { animation: 'pop' as const, delay: 0.5, opacity: 1 }, 0, 4).scale, 0.95);
  const zoomEnds = ids.map(id => computeElementAnimationState(
    { id, animation: 'none' as const, delay: 0, opacity: 1, exitAnimation: 'zoom-out' as const },
    4, 4).scale);
  assert.ok(new Set(zoomEnds.map(s => s.toFixed(4))).size >= 4,
    `zoom-out end scales identical: ${zoomEnds}`);
  const peakOf = (loopAnimation: 'heartbeat' | 'shimmer', id: string) => {
    let peak = 0;
    for (let f = 0; f <= 360; f++) {
      const s = computeElementAnimationState(
        { id, animation: 'none' as const, delay: 0, opacity: 1, loopAnimation, loopSpeed: 1 },
        1 + f / 60, 8);
      peak = Math.max(peak, Math.abs(s.scale - 1), Math.abs(1 - s.opacity));
    }
    return peak;
  };
  for (const loop of ['heartbeat', 'shimmer'] as const) {
    const peaks = ids.map(id => peakOf(loop, id));
    assert.ok(new Set(peaks.map(p => p.toFixed(4))).size >= 4,
      `${loop} peaks identical: ${peaks}`);
    assert.ok(peaks.every(p => p > 0.005), `${loop} dead: ${peaks}`);
  }
});

test('late-cued layer without exit still lands before the cut', () => {
  // Cued at 1.8s in a 2.2s scene, 0.55s entrance, no exit: the
  // old fitting exempted no-exit layers, so at the cut it was
  // still 92% opaque and short of its place — never arrived.
  const el = { animation: 'slide-up' as const, delay: 1.8, opacity: 1, animDuration: 0.55 };
  const atCut = computeElementAnimationState(el, 2.2, 2.2);
  assert.ok(atCut.opacity > 0.99, `opacity at cut ${atCut.opacity}`);
  assert.ok(Math.abs(atCut.translateY) < 0.05, `translateY at cut ${atCut.translateY}`);
  // A readable hold: fully present before the final frames.
  const hold = computeElementAnimationState(el, 2.1, 2.2);
  assert.ok(hold.opacity > 0.99, `opacity in hold ${hold.opacity}`);
  // Roomy scenes keep the authored duration untouched.
  const roomy = computeElementAnimationState({ ...el, delay: 0.5 }, 1.05, 4);
  assert.ok(roomy.opacity > 0.99 && Math.abs(roomy.translateY) < 0.05,
    'roomy entrance lands at authored end');
  const midRoomy = computeElementAnimationState({ ...el, delay: 0.5 }, 0.775, 4);
  assert.ok(midRoomy.opacity < 0.9, `roomy mid-entrance ${midRoomy.opacity} not compressed`);
});

test('owner verdict: new exits render calm, in their own direction', () => {
  const end = (exitAnimation: 'slide-up-out' | 'slide-left-out' | 'rotate-out') =>
    computeElementAnimationState(
      { animation: 'none' as const, delay: 0, opacity: 1, exitAnimation }, 4, 4);
  assert.ok(end('slide-up-out').translateY < 0 && end('slide-up-out').translateY >= -18,
    `slide-up-out travel ${end('slide-up-out').translateY}px`);
  assert.ok(end('slide-left-out').translateX < 0 && end('slide-left-out').translateX >= -24,
    `slide-left-out travel ${end('slide-left-out').translateX}px`);
  assert.ok(end('rotate-out').rotationDelta > 0 && end('rotate-out').rotationDelta <= 4,
    `rotate-out angle ${end('rotate-out').rotationDelta}deg`);
  assert.equal(end('rotate-out').scale, 1, 'rotate-out never shrinks');
});

test('owner verdict: pre-cue pose is the entrance start, no teleport at the delay', () => {
  // Slide/bounce layers sat at identity before their cue and
  // jumped 18-24px to the entrance offset on the first frame
  // after it — visible in the paused ghost/edit view and the
  // bridge lead even though playback opacity was still ~0.
  const animations = ['fade', 'slide-up', 'slide-down', 'slide-left', 'slide-right',
    'pop', 'zoom-in', 'rotate-in', 'bounce-in', 'blur-in'] as const;
  const easings = ['linear', 'ease-in', 'ease-out', 'ease-in-out', 'spring', 'elastic', 'bounce'] as const;
  for (const animation of animations) for (const easing of easings) {
    const el = { id: 'obj', animation, easing, delay: 0.8, animDuration: 0.55, opacity: 1 };
    const before = computeElementAnimationState(el, 0.8, 3.2);
    const first = computeElementAnimationState(el, 0.8 + 1 / 60, 3.2);
    assert.ok(Math.abs(first.translateX - before.translateX) < 2,
      `${animation}/${easing} x jump ${before.translateX} -> ${first.translateX}`);
    assert.ok(Math.abs(first.translateY - before.translateY) < 2,
      `${animation}/${easing} y jump ${before.translateY} -> ${first.translateY}`);
    assert.ok(Math.abs(first.scale - before.scale) < 0.02,
      `${animation}/${easing} scale jump ${before.scale} -> ${first.scale}`);
    assert.ok(Math.abs(first.rotationDelta - before.rotationDelta) < 0.5,
      `${animation}/${easing} rotation jump ${before.rotationDelta} -> ${first.rotationDelta}`);
    assert.equal(before.opacity, 0, `${animation} hidden before its cue`);
  }
  // The start pose itself: slide-left waits 24px right of place.
  const waiting = computeElementAnimationState(
    { animation: 'slide-left' as const, delay: 0.8, opacity: 1 }, 0.4, 3.2);
  assert.ok(waiting.translateX >= 18 && waiting.translateX <= 24, `start pose travel ${waiting.translateX}`);
});

test('owner verdict: late-cued compressed entrance does not teleport its travel', () => {
  // Probe: slide-left + bounce easing cued at 0.72s in a 1.2s
  // scene compressed to the 0.18s entrance floor but kept the
  // full 24px travel — 10.4px in one 60fps frame. Amplitude
  // now scales with the fitted duration; peak per-frame travel
  // stays at the authored entrance's pace, direction kept.
  const el = {
    id: 'obj', animation: 'slide-left' as const, easing: 'bounce' as const,
    delay: 0.72, animDuration: 0.55, exitAnimation: 'slide-left-out' as const,
    exitDuration: 0.45, opacity: 1,
  };
  let prev = computeElementAnimationState(el, 0, 1.2);
  let peak = 0;
  for (let f = 1; f <= 72; f++) {
    const s = computeElementAnimationState(el, f / 60, 1.2);
    peak = Math.max(peak, Math.abs(s.translateX - prev.translateX));
    prev = s;
  }
  assert.ok(peak < 4, `peak per-frame travel ${peak}px`);
  const waiting = computeElementAnimationState(el, 0.4, 1.2);
  assert.ok(waiting.translateX > 4 && waiting.translateX < 24,
    `compressed start pose keeps direction, scaled: ${waiting.translateX}`);
  // Roomy scene untouched: full 24px travel, full start pose.
  const roomy = computeElementAnimationState({ ...el, delay: 0.2 }, 0.1, 4);
  assert.ok(roomy.translateX >= 18 && roomy.translateX <= 24, `roomy travel ${roomy.translateX}`);
});

test('owner verdict: living loop is visible in a short word-cued scene', () => {
  // Live 9638a16: "no animation at all, no motion at all."
  // Probe: delay 0.6s in a 1.3s scene, float range was ~2px —
  // the fixed 0.45s loop ramp + exit envelope ate the hold,
  // and the 1.43s float period never completed a breath.
  const range = (loopAnimation: 'float' | 'bob' | 'sway') => {
    let minY = Infinity, maxY = -Infinity, maxRot = 0, prevY = 0, peakStep = 0;
    for (let f = 0; f <= 78; f++) {
      const s = computeElementAnimationState(
        { id: 'scene1-director-subject', animation: 'fade' as const, easing: 'ease-out' as const,
          delay: 0.6, animDuration: 0.6, opacity: 1, loopAnimation, loopSpeed: 1,
          exitAnimation: 'fade-out' as const, exitDuration: 0.45 },
        f / 60, 1.3);
      minY = Math.min(minY, s.translateY); maxY = Math.max(maxY, s.translateY);
      maxRot = Math.max(maxRot, Math.abs(s.rotationDelta));
      if (f > 36) peakStep = Math.max(peakStep, Math.abs(s.translateY - prevY));
      prevY = s.translateY;
    }
    return { y: maxY - minY, rot: maxRot, peakStep };
  };
  assert.ok(range('float').y > 3.5, `float range ${range('float').y}px`);
  assert.ok(range('bob').y > 3.5, `bob range ${range('bob').y}px`);
  assert.ok(range('sway').rot > 1, `sway ${range('sway').rot}deg`);
  // Visible, not jitter: per-frame step stays calm at 60fps.
  assert.ok(range('float').peakStep < 1, `float step ${range('float').peakStep}px/frame`);
  assert.ok(range('bob').peakStep < 1, `bob step ${range('bob').peakStep}px/frame`);
});

test('owner verdict: same loop kind never moves identically on two objects', () => {
  // Live a9351b8: "most hated thing is the motion parts" — same
  // every scene, too much and too little and jerky. Every loop
  // was a pure sine at slot-fixed speed; sway rocked whole
  // illustrations +-1.6deg, bob pistoned on a 0.625s period.
  const curve = (id: string, loopAnimation: 'float' | 'bob' | 'sway') => {
    const ys: number[] = [], xs: number[] = [], rots: number[] = [];
    let peakStep = 0, prevY = 0;
    for (let f = 0; f <= 240; f++) {
      const s = computeElementAnimationState(
        { id, animation: 'none' as const, delay: 0, opacity: 1, loopAnimation, loopSpeed: 1 },
        1 + f / 60, 8);
      ys.push(s.translateY); xs.push(s.translateX); rots.push(s.rotationDelta);
      if (f > 0) peakStep = Math.max(peakStep, Math.abs(s.translateY - prevY));
      prevY = s.translateY;
    }
    return { ys, xs, rots, peakStep,
      yRange: Math.max(...ys) - Math.min(...ys),
      xRange: Math.max(...xs) - Math.min(...xs),
      rotRange: Math.max(...rots) - Math.min(...rots) };
  };
  for (const loop of ['float', 'bob', 'sway'] as const) {
    const a = curve('scene1-director-subject', loop);
    const b = curve('scene7-director-relation', loop);
    const maxDiff = Math.max(...a.ys.map((y, i) => Math.abs(y - b.ys[i])),
      ...a.xs.map((x, i) => Math.abs(x - b.xs[i])),
      ...a.rots.map((r, i) => Math.abs(r - b.rots[i])));
    assert.ok(maxDiff > 0.5, `${loop} curves differ between objects (${maxDiff})`);
    assert.ok(a.peakStep < 0.6, `${loop} calm per-frame step ${a.peakStep}px`);
    // Visible living motion, not almost-none.
    assert.ok(a.yRange + a.xRange + a.rotRange > 2.5,
      `${loop} visible range y${a.yRange} x${a.xRange} rot${a.rotRange}`);
  }
  // Sway is calmed: no more +-1.6deg rocking sign.
  assert.ok(curve('scene1-director-subject', 'sway').rotRange <= 3.15,
    'sway rotation range calmed');
  // Same entrance kind, different gesture size per object.
  const start = (id: string) => computeElementAnimationState(
    { id, animation: 'slide-left' as const, delay: 0.5, opacity: 1 }, 0.5, 4).translateX;
  assert.notEqual(start('scene1-director-subject'), start('scene7-director-relation'));
});
