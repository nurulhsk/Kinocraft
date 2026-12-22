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
  reorderItems,
  sampleEasingCurve,
  snapPosition,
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
  assert.ok(spinning.rotationDelta > 40);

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
  assert.ok(evaluateEasing('ease-in', 0.5) < 0.25);
  assert.ok(evaluateEasing('ease-out', 0.5) > 0.75);
  assert.equal(evaluateEasing('linear', 0.5), 0.5);

  // Elastic & Spring intentionally overshoot 1.0 before settling
  const elasticMax = Math.max(...sampleEasingCurve('elastic', 40).map((p) => p.y));
  const springMax = Math.max(...sampleEasingCurve('spring', 40).map((p) => p.y));
  assert.ok(elasticMax > 1.05, 'elastic curve should overshoot 1.0');
  assert.ok(springMax > 1.05, 'spring curve should overshoot 1.0');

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
