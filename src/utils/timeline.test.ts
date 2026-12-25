import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addedElementPosition,
  alignElementPosition,
  anchoredResizePosition,
  aspectLockedResizeBounds,
  centreResizeBounds,
  createTimelineIndex,
  clampElementBounds,
  droppedElementPosition,
  duplicateElementPosition,
  elementTransformPatch,
  elementVisualSize,
  computeElementAnimationState,
  evaluateEasing,
  formatTimecode,
  getCanvasDimensions,
  getSceneAtTime,
  getSceneStartTime,
  getTotalDuration,
  layerTimelineInfo,
  nudgeElementPosition,
  reorderItems,
  resizeDeltaForRotation,
  resizeElementBounds,
  rotateElementPatch,
  sampleEasingCurve,
  snapPosition,
  snapResizeBounds,
  spinLoopAngleDeg,
  typedAnimDurationPatch,
  typedDelayPatch,
  typedExitDurationPatch,
  typedFontSizePatch,
  typedLoopSpeedPatch,
  typedOpacityPatch,
  typedRotationPatch,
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

test('owner verdict: full-frame background keeps covering the frame when dragged or resized', () => {
  // Resizing the backdrop, even outward, must not shrink it off
  // the frame edge (old cap made it 96x92 instantly).
  assert.deepEqual(clampElementBounds(0, 0, 102, 102), { x: 0, y: 0, width: 102, height: 102 });
  assert.deepEqual(clampElementBounds(0, 0, 100, 100), { x: 0, y: 0, width: 100, height: 100 });
  // The 103% overscan effect layer keeps its size and may only
  // shift within its overscan, always covering the frame.
  assert.deepEqual(clampElementBounds(-1.5, -1.5, 103, 103), { x: -1.5, y: -1.5, width: 103, height: 103 });
  assert.equal(clampElementBounds(2, -9, 103, 103).x, 0);
  assert.equal(clampElementBounds(2, -9, 103, 103).y, -3);
  // A 100-wide ground band keeps its width; it can move
  // vertically but never sideways off the frame.
  assert.deepEqual(clampElementBounds(0, 49, 100, 51), { x: 0, y: 49, width: 100, height: 51 });
  const bandMoved = snapPosition(6, 40, 100, 51);
  assert.equal(bandMoved.x, 0);
  assert.equal(bandMoved.y, 40);
  // Dragging the backdrop itself cannot expose a bare edge.
  const backdropMoved = snapPosition(5, 3, 100, 100);
  assert.equal(backdropMoved.x, 0);
  assert.equal(backdropMoved.y, 0);
  // Small layers resize without jumping bigger: letterbox bar
  // height and a small badge keep their size.
  assert.deepEqual(clampElementBounds(0, 95.5, 100, 4.5), { x: 0, y: 95.5, width: 100, height: 4.5 });
  assert.deepEqual(clampElementBounds(10, 10, 4, 3), { x: 10, y: 10, width: 4, height: 3 });
  // Ordinary objects still clamp inside the stage as before.
  assert.deepEqual(clampElementBounds(90, 90, 30, 20), { x: 70, y: 80, width: 30, height: 20 });
});

test('owner verdict: resize stops at the frame edge, bleed placement survives a drag', () => {
  // Bottom-right resize anchors the top-left corner: an object
  // at the right/bottom edge grows only to the edge, never past
  // it (the old clamp shifted x/y and the caller discarded that,
  // so x=80 resized to width 35 ended at 115, cropped).
  assert.deepEqual(
    resizeElementBounds({ x: 80, y: 75, width: 15, height: 15 }, 35, 35),
    { x: 80, y: 75, width: 20, height: 25 }
  );
  // Interior object resizes freely; small layer keeps its size.
  assert.deepEqual(
    resizeElementBounds({ x: 10, y: 10, width: 20, height: 20 }, 34, 28),
    { x: 10, y: 10, width: 34, height: 28 }
  );
  assert.deepEqual(
    resizeElementBounds({ x: 10, y: 10, width: 4, height: 3 }, 4, 3),
    { x: 10, y: 10, width: 4, height: 3 }
  );
  // Frame-covering layers still grow into overscan: backdrop
  // outward, 103% effect, 100-wide ground band.
  assert.deepEqual(
    resizeElementBounds({ x: 0, y: 0, width: 100, height: 100 }, 102, 102),
    { x: 0, y: 0, width: 102, height: 102 }
  );
  assert.deepEqual(
    resizeElementBounds({ x: -1.5, y: -1.5, width: 103, height: 103 }, 105, 104),
    { x: -1.5, y: -1.5, width: 105, height: 104 }
  );
  assert.equal(resizeElementBounds({ x: 0, y: 49, width: 100, height: 51 }, 104, 60).width, 104);
  // A layer already overflowing does not jump smaller on a
  // shrink drag, and cannot grow further past its own size.
  assert.deepEqual(
    resizeElementBounds({ x: 80, y: 40, width: 30, height: 20 }, 29, 20),
    { x: 80, y: 40, width: 29, height: 20 }
  );
  assert.equal(resizeElementBounds({ x: 80, y: 40, width: 30, height: 20 }, 40, 20).width, 30);
  // A partly off-frame bleed object keeps its placement on a
  // small drag instead of jumping inside, and can still be
  // dragged back in; an ordinary object still clamps inside.
  assert.equal(snapPosition(-4, 30, 20, 20, 2.2, { x: -5, y: 30 }).x, -4);
  // Dragged back in beyond the magnet it rests where dropped;
  // inside the magnet it rests flush on the frame edge.
  assert.equal(snapPosition(3, 30, 20, 20, 2.2, { x: -5, y: 30 }).x, 3);
  assert.equal(snapPosition(2, 30, 20, 20, 2.2, { x: -5, y: 30 }).x, 0);
  assert.equal(snapPosition(-4, 30, 20, 20).x, 0);
  assert.equal(snapPosition(95, 30, 20, 20, 2.2, { x: 85, y: 30 }).x, 85);
  // The backdrop still cannot be dragged off the frame even
  // with a preserved start.
  assert.equal(snapPosition(5, 3, 100, 100, 2.2, { x: 0, y: 0 }).x, 0);
});

test('owner verdict: align, nudge and duplicate never expose the frame or jump a layer', () => {
  const backdrop = { x: 0, y: 0, width: 100, height: 100 };
  const effect = { x: -1.5, y: -1.5, width: 103, height: 103 };
  // Align-left used to put the backdrop at x=6, baring the left
  // strip; a covering layer aligns within its overscan only.
  assert.deepEqual(alignElementPosition(backdrop, 'left'), { x: 0 });
  assert.deepEqual(alignElementPosition(backdrop, 'right'), { x: 0 });
  assert.deepEqual(alignElementPosition(backdrop, 'center-v'), { y: 0 });
  assert.deepEqual(alignElementPosition(effect, 'left'), { x: 0 });
  assert.deepEqual(alignElementPosition(effect, 'right'), { x: -3 });
  assert.deepEqual(alignElementPosition(effect, 'center-h'), { x: -1.5 });
  // A 100-wide ground band aligns sideways nowhere; vertically
  // it centres as asked.
  assert.deepEqual(alignElementPosition({ x: 0, y: 49, width: 100, height: 51 }, 'left'), { x: 0 });
  assert.deepEqual(alignElementPosition({ x: 0, y: 49, width: 100, height: 51 }, 'center-v'), { y: 24.5 });
  // Ordinary objects keep the old margins; a wide one stops at
  // the frame edge instead of overflowing it.
  assert.deepEqual(alignElementPosition({ x: 40, y: 40, width: 20, height: 20 }, 'left'), { x: 6 });
  assert.deepEqual(alignElementPosition({ x: 40, y: 40, width: 20, height: 20 }, 'right'), { x: 74 });
  assert.deepEqual(alignElementPosition({ x: 0, y: 40, width: 96, height: 20 }, 'left'), { x: 4 });
  // Nudging the overscan effect moves one step inside its
  // overscan (the old arithmetic jumped -1.5 to -3 or 0), and
  // the backdrop does not move at all.
  assert.equal(nudgeElementPosition(effect, 1, 0).x, -0.5);
  assert.equal(nudgeElementPosition(effect, -1, 0).x, -2.5);
  assert.equal(nudgeElementPosition(backdrop, 1, 0).x, 0);
  assert.equal(nudgeElementPosition(backdrop, 0, -3).y, 0);
  // A bleed/overflow object nudges by the step, not back inside,
  // and can never be nudged completely off stage.
  assert.equal(nudgeElementPosition({ x: -5, y: 30, width: 20, height: 20 }, -1, 0).x, -6);
  assert.equal(nudgeElementPosition({ x: 80, y: 30, width: 30, height: 20 }, 1, 0).x, 81);
  assert.equal(nudgeElementPosition({ x: -19, y: 30, width: 20, height: 20 }, -3, 0).x, -19);
  assert.equal(nudgeElementPosition({ x: 98, y: 30, width: 20, height: 20 }, 3, 0).x, 99);
  // Duplicating the backdrop used to place the copy at (-8,-10);
  // covering layers duplicate in place, ordinary ones step
  // down-right, and a bleed layer steps back toward the frame
  // instead of landing exactly under the original.
  assert.deepEqual(duplicateElementPosition(backdrop), { x: 0, y: 0 });
  assert.deepEqual(duplicateElementPosition(effect), { x: 0, y: 0 });
  assert.deepEqual(duplicateElementPosition({ x: 10, y: 10, width: 20, height: 20 }), { x: 14, y: 14 });
  assert.deepEqual(duplicateElementPosition({ x: 70, y: 68, width: 20, height: 20 }), { x: 74, y: 72 });
  assert.deepEqual(duplicateElementPosition({ x: -5, y: 30, width: 20, height: 20 }), { x: -1, y: 34 });
  assert.deepEqual(duplicateElementPosition({ x: 80, y: 30, width: 30, height: 20 }), { x: 76, y: 34 });
});

test('owner verdict: duplicate never lands hidden under the original at the margin', () => {
  // The old margin cap (92/90) made a layer near the
  // right/bottom margin duplicate exactly in place: edge at
  // the cap copied to itself, edge past it kept its placement,
  // so Duplicate looked broken and repeated paste stacked
  // every copy on one spot once the cascade reached the cap.
  // The copy now steps down-right while its visual edge stays
  // inside the frame, else back up-left — always visibly
  // offset, never pushed off frame, covering layers in place.
  assert.deepEqual(duplicateElementPosition({ x: 72, y: 70, width: 20, height: 20 }), { x: 76, y: 74 });
  assert.deepEqual(duplicateElementPosition({ x: 76, y: 76, width: 20, height: 20 }), { x: 80, y: 80 });
  assert.deepEqual(duplicateElementPosition({ x: 78, y: 10, width: 20, height: 20 }), { x: 74, y: 14 });
  // A near-frame-wide layer steps back only to the frame edge,
  // never into new bleed; the other axis still offsets it.
  assert.deepEqual(duplicateElementPosition({ x: 2, y: 10, width: 96, height: 20 }), { x: 0, y: 14 });
  // Paste cascade keeps moving instead of stacking at the cap.
  let spot = { x: 60, y: 60, width: 20, height: 20 };
  const seen = new Set<string>();
  for (let i = 0; i < 5; i++) {
    spot = { ...spot, ...duplicateElementPosition(spot) };
    seen.add(`${spot.x},${spot.y}`);
  }
  assert.equal(seen.size, 5);
  // Covering layers still duplicate in place within overscan.
  assert.deepEqual(duplicateElementPosition({ x: 0, y: 0, width: 100, height: 100 }), { x: 0, y: 0 });
  assert.deepEqual(duplicateElementPosition({ x: -1.5, y: -1.5, width: 103, height: 103 }), { x: 0, y: 0 });
});

test('owner verdict: align moves the rotated edge she sees, not the unrotated box', () => {
  // Align used the unrotated box: a 60x10 bar turned 90° is a thin
  // vertical strip on stage, but align-left put its visual left
  // edge at 33 and align-right its visual right edge at 67 — the
  // buttons looked broken. The visual edge now lands on the same
  // 6/94 margins an unrotated layer gets.
  const visualEdges = (el: { width: number; height: number; rotation: number }, x: number, aspect: number) => {
    const vw = elementVisualSize(el, aspect).width;
    const cx = x + el.width / 2;
    return { left: cx - vw / 2, right: cx + vw / 2 };
  };
  for (const aspect of [16 / 9, 9 / 16, 1]) {
    for (const el of [
      { x: 20, y: 45, width: 60, height: 10, rotation: 90 },
      { x: 20, y: 45, width: 60, height: 10, rotation: 45 },
      { x: 40, y: 40, width: 20, height: 20, rotation: -30 },
    ]) {
      const left = alignElementPosition(el, 'left', aspect);
      assert.ok(Math.abs(visualEdges(el, left.x!, aspect).left - 6) < 0.01,
        `left ${JSON.stringify({ el, aspect, left })}`);
      const right = alignElementPosition(el, 'right', aspect);
      assert.ok(Math.abs(visualEdges(el, right.x!, aspect).right - 94) < 0.01,
        `right ${JSON.stringify({ el, aspect, right })}`);
    }
  }
  // Centre modes turn about the centre, so they are unchanged.
  assert.deepEqual(
    alignElementPosition({ x: 20, y: 45, width: 60, height: 10, rotation: 90 }, 'center-h'),
    { x: 20 },
  );
  // A frame-covering layer she rotated keeps the overscan rule:
  // align never bares the frame behind the backdrop.
  assert.deepEqual(
    alignElementPosition({ x: 0, y: 0, width: 100, height: 100, rotation: 10 }, 'left'),
    { x: 0 },
  );
  assert.deepEqual(
    alignElementPosition({ x: -1.5, y: -1.5, width: 103, height: 103, rotation: 10 }, 'right'),
    { x: -3 },
  );
  // Unrotated layers keep the old margins exactly.
  assert.deepEqual(alignElementPosition({ x: 40, y: 40, width: 20, height: 20, rotation: 0 }, 'left'), { x: 6 });
  assert.deepEqual(alignElementPosition({ x: 40, y: 40, width: 20, height: 20 }, 'right'), { x: 74 });
});

test('owner verdict: align top and bottom mirror left and right, covering layer never bares frame', () => {
  // The align row offered left/centre/right horizontally but only
  // centre vertically — top/bottom placement meant dragging or
  // nudging by eye, and the modes fell through to centre-x.
  const backdrop = { x: 0, y: 0, width: 100, height: 100 };
  const effect = { x: -1.5, y: -1.5, width: 103, height: 103 };
  assert.deepEqual(alignElementPosition({ x: 40, y: 40, width: 20, height: 20 }, 'top'), { y: 6 });
  assert.deepEqual(alignElementPosition({ x: 40, y: 40, width: 20, height: 20 }, 'bottom'), { y: 74 });
  // A tall layer stops at the frame edge instead of overflowing.
  assert.deepEqual(alignElementPosition({ x: 40, y: 0, width: 20, height: 96 }, 'top'), { y: 4 });
  assert.deepEqual(alignElementPosition({ x: 40, y: 0, width: 20, height: 96 }, 'bottom'), { y: 0 });
  // Covering layers align within overscan only, rotated or not.
  assert.deepEqual(alignElementPosition(backdrop, 'top'), { y: 0 });
  assert.deepEqual(alignElementPosition(backdrop, 'bottom'), { y: 0 });
  assert.deepEqual(alignElementPosition(effect, 'top'), { y: 0 });
  assert.deepEqual(alignElementPosition(effect, 'bottom'), { y: -3 });
  assert.deepEqual(
    alignElementPosition({ x: 0, y: 0, width: 100, height: 100, rotation: 10 }, 'bottom'),
    { y: 0 },
  );
  // A 100-wide ground band aligns vertically as asked.
  assert.deepEqual(alignElementPosition({ x: 0, y: 20, width: 100, height: 51 }, 'top'), { y: 6 });
  assert.deepEqual(alignElementPosition({ x: 0, y: 20, width: 100, height: 51 }, 'bottom'), { y: 43 });
  // Rotated: the visual top/bottom edge lands on the 6/94 margin
  // at every aspect, like left/right.
  const visualEdges = (el: { width: number; height: number; rotation: number }, y: number, aspect: number) => {
    const vh = elementVisualSize(el, aspect).height;
    const cy = y + el.height / 2;
    return { top: cy - vh / 2, bottom: cy + vh / 2 };
  };
  for (const aspect of [16 / 9, 9 / 16, 1]) {
    for (const el of [
      { x: 45, y: 20, width: 10, height: 60, rotation: 90 },
      { x: 20, y: 45, width: 60, height: 10, rotation: 45 },
      { x: 40, y: 40, width: 20, height: 20, rotation: -30 },
    ]) {
      const top = alignElementPosition(el, 'top', aspect);
      assert.ok(Math.abs(visualEdges(el, top.y!, aspect).top - 6) < 0.01,
        `top ${JSON.stringify({ el, aspect, top })}`);
      const bottom = alignElementPosition(el, 'bottom', aspect);
      assert.ok(Math.abs(visualEdges(el, bottom.y!, aspect).bottom - 94) < 0.01,
        `bottom ${JSON.stringify({ el, aspect, bottom })}`);
    }
  }
});

test('owner verdict: align lands exact on fractional and odd sizes, never integer-rounded', () => {
  // Align targets used to Math.round: a 33.33-wide layer
  // align-right put its edge at 94.33 instead of the 94
  // margin, a 33-wide layer centred at 50.5, a 33.33-tall
  // layer align-bottom at 94.33, and the 103% overscan effect
  // centred at -1 instead of -1.5. Most generated layers are
  // fractional or odd-sized, so the buttons visibly missed
  // the margin/centre they promise.
  const frac = { x: 0, y: 0, width: 33.33, height: 33.33 };
  assert.deepEqual(alignElementPosition(frac, 'right'), { x: 60.67 });
  assert.deepEqual(alignElementPosition(frac, 'bottom'), { y: 60.67 });
  assert.equal(alignElementPosition(frac, 'right').x! + frac.width, 94);
  assert.equal(alignElementPosition(frac, 'bottom').y! + frac.height, 94);
  const odd = { x: 0, y: 0, width: 33, height: 33 };
  assert.deepEqual(alignElementPosition(odd, 'center-h'), { x: 33.5 });
  assert.deepEqual(alignElementPosition(odd, 'center-v'), { y: 33.5 });
  assert.equal(alignElementPosition(odd, 'center-h').x! + odd.width / 2, 50);
  assert.equal(alignElementPosition(odd, 'center-v').y! + odd.height / 2, 50);
  // Fractional centre keeps 2dp storage precision.
  assert.deepEqual(
    alignElementPosition({ x: 0, y: 0, width: 20.25, height: 20.25 }, 'center-h'),
    { x: 39.88 },
  );
  // Covering layers centre within their overscan exactly and
  // still never bare the frame.
  const effect = { x: -1.5, y: -1.5, width: 103, height: 103 };
  assert.deepEqual(alignElementPosition(effect, 'center-h'), { x: -1.5 });
  assert.deepEqual(alignElementPosition(effect, 'center-v'), { y: -1.5 });
  // Even sizes and the 6 margin are unchanged.
  assert.deepEqual(alignElementPosition({ x: 40, y: 40, width: 20, height: 20 }, 'right'), { x: 74 });
  assert.deepEqual(alignElementPosition({ x: 40, y: 40, width: 20, height: 20 }, 'center-h'), { x: 40 });
  assert.deepEqual(alignElementPosition({ x: 40, y: 40, width: 20, height: 20 }, 'left'), { x: 6 });
  assert.deepEqual(alignElementPosition({ x: 40, y: 40, width: 20, height: 20 }, 'top'), { y: 6 });
  // A wide fractional layer still stops at the frame edge.
  assert.deepEqual(alignElementPosition({ x: 0, y: 40, width: 96.5, height: 20 }, 'right'), { x: 0 });
  assert.deepEqual(alignElementPosition({ x: 0, y: 40, width: 96.5, height: 20 }, 'left'), { x: 3.5 });
});

test('owner verdict: drag, nudge and duplicate follow the rotated box she sees', () => {
  // Click-cycle, resize and align already read the rotated box;
  // drag clamp, nudge and duplicate still read the unrotated
  // one. A 60x10 bar turned 90° is a thin vertical strip
  // (visual 5.6 wide, 106.7 tall at 16:9), but dragging it
  // stopped its visual left edge at 27 and its visual right
  // edge at 73 — it could never reach either frame edge — and
  // nudging it walked the strip completely off stage.
  const aspect = 16 / 9;
  const bar = { x: 20, y: 45, width: 60, height: 10, rotation: 90 };
  const vs = elementVisualSize(bar, aspect);
  const edges = (x: number, y: number) => ({
    left: x + bar.width / 2 - vs.width / 2,
    right: x + bar.width / 2 + vs.width / 2,
    top: y + bar.height / 2 - vs.height / 2,
    bottom: y + bar.height / 2 + vs.height / 2,
  });
  const drag = (x: number, y: number) =>
    snapPosition(x, y, bar.width, bar.height, 2.2, { x: bar.x, y: bar.y }, bar.rotation, aspect);
  assert.ok(Math.abs(edges(drag(-50, 45).x, 45).left) < 0.01);
  assert.ok(Math.abs(edges(drag(150, 45).x, 45).right - 100) < 0.01);
  // Vertically the strip is frame-sized, so it covers: dragging
  // up/down stops with the visual box still spanning the frame.
  assert.ok(Math.abs(edges(20, drag(20, -50).y).bottom - 100) < 0.01);
  assert.ok(Math.abs(edges(20, drag(20, 150).y).top) < 0.01);
  // Centre snap still snaps (rotation is about the centre).
  const snapped = drag(21, 46);
  assert.equal(snapped.snappedX, true);
  assert.equal(snapped.x, 20);
  // A rotated bleed start keeps its placement on a small drag.
  const bleed = snapPosition(-30, 45, 60, 10, 2.2, { x: -32, y: 45 }, 90, aspect);
  assert.equal(bleed.x, -30);
  // Nudging never loses the strip: at least 1% of the visual
  // box stays on stage in every direction, one step at a time.
  for (const [dx, dy] of [[3, 0], [-3, 0], [0, 3], [0, -3]] as const) {
    let el = { ...bar };
    for (let i = 0; i < 60; i++) el = { ...el, ...nudgeElementPosition(el, dx, dy, aspect) };
    const e = edges(el.x, el.y);
    assert.ok(e.right >= 1 - 0.01 && e.left <= 99 + 0.01 && e.bottom >= 1 - 0.01 && e.top <= 99 + 0.01,
      `nudge ${dx},${dy} ${JSON.stringify(e)}`);
  }
  assert.equal(nudgeElementPosition(bar, 1, 0, aspect).x, 21);
  // Duplicate steps by the visual edge: the strip copies 4
  // right while its visual edge stays inside the frame, even
  // though its unrotated box already overflows the old margin
  // cap — past that cap it used to duplicate in place, hidden.
  assert.equal(duplicateElementPosition({ x: 55, y: 45, width: 60, height: 10, rotation: 90 }, aspect).x, 59);
  assert.equal(duplicateElementPosition({ x: 62, y: 45, width: 60, height: 10, rotation: 90 }, aspect).x, 66);
  // A rotated square dragged to the corner stops with its
  // visual box inside the frame, not cropped by it.
  const square = clampElementBounds(95, 95, 20, 20, undefined, 45, aspect);
  const sv = elementVisualSize({ width: 20, height: 20, rotation: 45 }, aspect);
  assert.ok(Math.abs(square.x + 10 + sv.width / 2 - 100) < 0.01);
  assert.ok(Math.abs(square.y + 10 + sv.height / 2 - 100) < 0.01);
  // A frame-covering layer she rotated still never bares the
  // frame on drag or nudge.
  assert.deepEqual(
    snapPosition(5, 3, 100, 100, 2.2, { x: 0, y: 0 }, 10, aspect),
    { x: 0, y: 0, snappedX: false, snappedY: false, guideX: null, guideY: null, guidesX: [], guidesY: [] },
  );
  assert.equal(nudgeElementPosition({ x: 0, y: 0, width: 100, height: 100, rotation: 10 }, 3, 0, aspect).x, 0);
  // Unrotated layers keep the old bounds exactly.
  assert.deepEqual(clampElementBounds(90, 90, 30, 20), { x: 70, y: 80, width: 30, height: 20 });
  assert.equal(nudgeElementPosition({ x: 98, y: 30, width: 20, height: 20 }, 3, 0).x, 99);
  assert.deepEqual(duplicateElementPosition({ x: 10, y: 10, width: 20, height: 20 }), { x: 14, y: 14 });
});

test('owner verdict: a saved full-frame layer re-added from the vault still covers the frame', () => {
  // Tap-add used its own margin arithmetic: a vault-saved
  // 100x100 backdrop landed at (4,8), baring the top/left strip
  // and cropping right/bottom; the 103% effect and a 100-wide
  // ground band did the same sideways.
  for (const offset of [0, 3, 6, 9]) {
    assert.deepEqual(addedElementPosition(100, 100, offset), { x: 0, y: 0 });
    const effect = addedElementPosition(103, 103, offset);
    assert.ok(effect.x <= 0 && effect.x + 103 >= 100, `effect x ${effect.x}`);
    assert.ok(effect.y <= 0 && effect.y + 103 >= 100, `effect y ${effect.y}`);
    assert.equal(addedElementPosition(100, 51, offset).x, 0);
  }
  // Wide/tall ordinary layers stay inside the frame, rounding
  // included.
  const wide = addedElementPosition(95.4, 40, 9);
  assert.ok(wide.x >= 0 && wide.x + 95.4 <= 100, `wide x ${wide.x}`);
  const tall = addedElementPosition(40, 92, 9);
  assert.ok(tall.y >= 0 && tall.y + 92 <= 100, `tall y ${tall.y}`);
  // Ordinary assets keep the old centred-with-offset placement.
  assert.deepEqual(addedElementPosition(36, 40, 0), { x: 32, y: 30 });
  assert.deepEqual(addedElementPosition(36, 40, 9), { x: 41, y: 39 });
});

test('owner verdict: library placement lands exact on fractional sizes, never integer-rounded', () => {
  // Tap-add centred a 36.5x40.5 asset at (32,30) instead of
  // (31.75,29.75), and a 92.6-tall asset at y=7 instead of the
  // frame-edge y=7.4 — the last placement path still rounding
  // to an integer grid after align was fixed. A file dropped
  // on the stage did the same in App, with its own clamp that
  // also put a wider-than-frame import at x=0 cropped right
  // instead of covering.
  assert.deepEqual(addedElementPosition(36.5, 40.5, 0), { x: 31.75, y: 29.75 });
  assert.deepEqual(addedElementPosition(36.5, 40.5, 3), { x: 34.75, y: 32.75 });
  assert.equal(addedElementPosition(40, 92.6, 9).y, 7.4);
  assert.equal(addedElementPosition(95.4, 40, 9).x, 4);
  // Dropped placement centres on the drop point exactly and
  // stops at the frame edge, covering layers cover, and a
  // rotated layer stops by the box she sees.
  assert.deepEqual(droppedElementPosition(36.5, 40.5, 50.25, 49.75), { x: 32, y: 29.5 });
  assert.deepEqual(droppedElementPosition(36.5, 40.5, 99, 99), { x: 63.5, y: 59.5 });
  assert.deepEqual(droppedElementPosition(36.5, 40.5, 0, 0), { x: 0, y: 0 });
  const cover = droppedElementPosition(103, 103, 90, 90);
  assert.ok(cover.x <= 0 && cover.x + 103 >= 100 && cover.y <= 0 && cover.y + 103 >= 100);
  assert.deepEqual(droppedElementPosition(60, 10, 50, 50, 90, 16 / 9), { x: 20, y: 45 });
  assert.equal(droppedElementPosition(60, 10, 99, 50, 90, 16 / 9).x, 67.19);
});

test('owner verdict: resizing a rotated layer grows along its own axes, anchor corner still', () => {
  // The handle rides the rotated corner, but screen dx/dy used to
  // feed width/height directly: dragging a 90° layer's handle down
  // (its visual length direction) grew its height across itself.
  assert.deepEqual(resizeDeltaForRotation(3, 4, 0), { dw: 3, dh: 4 });
  const down = resizeDeltaForRotation(0, 10, 90, 16 / 9);
  assert.ok(Math.abs(down.dw - 5.625) < 0.001 && Math.abs(down.dh) < 0.001, JSON.stringify(down));
  const right = resizeDeltaForRotation(10, 0, 90, 1);
  assert.ok(Math.abs(right.dw) < 0.001 && Math.abs(right.dh + 10) < 0.001, JSON.stringify(right));
  // Growing the rotated bar's width keeps its drawn top corner at
  // the same stage point instead of sliding it.
  const bar = { x: 10, y: 45, width: 80, height: 10 };
  assert.deepEqual(anchoredResizePosition(bar, 90, 10, 90, 1), { x: 5, y: 50 });
  assert.deepEqual(anchoredResizePosition(bar, 90, 20, 0, 1), { x: 10, y: 45 });
});

test('owner verdict: rotated resize stops at the visual frame edge, not the unrotated box', () => {
  // The resize cap read the unrotated box: a 45° square near
  // the corner grew until its visual bottom sat at 113, cropped
  // by the frame, while a 90° bar growing along its visual
  // length stopped at width 30 with its visual bottom at 86 —
  // the cap was x+width, a box that is not on stage.
  const aspect = 16 / 9;
  const visualBox = (
    orig: { x: number; y: number; width: number; height: number },
    width: number,
    height: number,
    rotation: number,
    ratio = aspect,
  ) => {
    const pos = anchoredResizePosition(orig, width, height, rotation, ratio);
    const visual = elementVisualSize({ width, height, rotation }, ratio);
    return {
      left: pos.x + width / 2 - visual.width / 2,
      right: pos.x + width / 2 + visual.width / 2,
      top: pos.y + height / 2 - visual.height / 2,
      bottom: pos.y + height / 2 + visual.height / 2,
    };
  };
  // 90° bar: growing its length now reaches the bottom edge
  // exactly instead of stopping early at the unrotated cap.
  const bar = { x: 70, y: 45, width: 20, height: 10 };
  const grown = resizeElementBounds(bar, 60, 10, 90, aspect);
  assert.ok(grown.width > 38 && grown.width < 38.3, JSON.stringify(grown));
  assert.ok(Math.abs(visualBox(bar, grown.width, grown.height, 90).bottom - 100) < 0.05);
  // Growing its thickness (visual width) is no longer capped
  // by 100-y: the visual box still has room to the left.
  const thick = resizeElementBounds(bar, 20, 80, 90, aspect);
  assert.equal(thick.height, 80);
  assert.ok(visualBox(bar, thick.width, thick.height, 90).left > 0);
  // 45° square near the corner: no visual edge past the frame,
  // and growth really used the room up to an edge.
  const square = { x: 75, y: 70, width: 20, height: 20 };
  const capped = resizeElementBounds(square, 40, 40, 45, aspect);
  const box = visualBox(square, capped.width, capped.height, 45);
  assert.ok(box.right <= 100.05 && box.bottom <= 100.05, JSON.stringify(box));
  assert.ok(Math.max(box.right, box.bottom) > 99.9, JSON.stringify(box));
  assert.ok(capped.width > 20 && capped.height > 20, JSON.stringify(capped));
  // Same judgement in a vertical project.
  const tall = { x: 60, y: 70, width: 20, height: 20 };
  const tallCapped = resizeElementBounds(tall, 45, 45, 45, 9 / 16);
  const tallBox = visualBox(tall, tallCapped.width, tallCapped.height, 45, 9 / 16);
  assert.ok(tallBox.right <= 100.05 && tallBox.bottom <= 100.05, JSON.stringify(tallBox));
  // A rotated bleed object cannot grow further past the edge
  // it already crosses, but a shrink drag still shrinks it.
  const bleed = { x: 35, y: 45, width: 60, height: 10 };
  assert.ok(visualBox(bleed, bleed.width, bleed.height, 90).bottom > 100);
  assert.equal(resizeElementBounds(bleed, 80, 10, 90, aspect).width, 60);
  assert.equal(resizeElementBounds(bleed, 40, 10, 90, aspect).width, 40);
  // A frame-covering layer she rotated still grows into
  // overscan, and unrotated resize is unchanged.
  assert.deepEqual(
    resizeElementBounds({ x: 0, y: 0, width: 100, height: 100 }, 102, 102, 10, aspect),
    { x: 0, y: 0, width: 102, height: 102 },
  );
  assert.deepEqual(
    resizeElementBounds({ x: 80, y: 75, width: 15, height: 15 }, 35, 35, 0, aspect),
    { x: 80, y: 75, width: 20, height: 25 },
  );
});

test('owner verdict: Shift resize keeps the layer shape, free resize unchanged', () => {
  // The corner handle took width and height independently, so
  // an uneven diagonal drag stretched the object she placed —
  // a 40x20 illustration dragged mostly sideways came out
  // 60x22 — with no way to grow it true.
  const orig = { x: 20, y: 30, width: 40, height: 20 };
  // Dominant axis sets one scale: sideways drag grows both.
  assert.deepEqual(aspectLockedResizeBounds(orig, 60, 22), { x: 20, y: 30, width: 60, height: 30 });
  // Mostly-downward drag: height drives, width follows.
  assert.deepEqual(aspectLockedResizeBounds(orig, 42, 30), { x: 20, y: 30, width: 60, height: 30 });
  // Shrink keeps shape too.
  assert.deepEqual(aspectLockedResizeBounds(orig, 20, 18), { x: 20, y: 30, width: 20, height: 10 });
  // At the frame edge the cap shrinks the scale uniformly
  // instead of capping one axis and breaking the ratio:
  // x=50 leaves 50 wide, so 40x20 stops at 50x25, not 50x40.
  assert.deepEqual(
    aspectLockedResizeBounds({ x: 50, y: 30, width: 40, height: 20 }, 80, 40),
    { x: 50, y: 30, width: 50, height: 25 },
  );
  // Rotated, the locked request stays same-ratio through the
  // visual-edge cap.
  const bar = { x: 40, y: 40, width: 30, height: 10 };
  const turned = aspectLockedResizeBounds(bar, 90, 12, 45, 16 / 9);
  assert.ok(Math.abs(turned.width / turned.height - 3) < 0.01, JSON.stringify(turned));
  assert.ok(turned.width > 30, JSON.stringify(turned));
  // Without Shift the free resize is exactly as before.
  assert.deepEqual(resizeElementBounds(orig, 60, 22), { x: 20, y: 30, width: 60, height: 22 });
});

test('owner verdict: Shift shrink stops at the size floor in proportion, shape never flattened', () => {
  // The 1% floor applied per axis after the locked scale, so
  // shrinking a 40x2 rule bar with Shift held came out 4x1 —
  // the thin axis hit the floor and stopped while the long
  // axis kept shrinking, 20:1 flattened to 4:1 (1x1 on a
  // harder drag), breaking the shape Shift promises to keep.
  const bar = { x: 30, y: 49, width: 40, height: 2 };
  // Corner, edge, Shift+Alt and rotated all stop where the
  // smaller axis reaches 1%, both axes in proportion.
  assert.deepEqual(aspectLockedResizeBounds(bar, 4, 0.2), { x: 30, y: 49, width: 20, height: 1 });
  assert.deepEqual(aspectLockedResizeBounds(bar, 0.4, 0.02), { x: 30, y: 49, width: 20, height: 1 });
  assert.deepEqual(
    aspectLockedResizeBounds(bar, 4, 2, 0, 16 / 9, 'right'),
    { x: 30, y: 49.5, width: 20, height: 1 },
  );
  assert.deepEqual(
    centreResizeBounds(bar, 4, 0.2, 0, 16 / 9, 'bottom-right', true),
    { x: 40, y: 49.5, width: 20, height: 1 },
  );
  assert.deepEqual(
    centreResizeBounds(bar, 4, 2, 0, 16 / 9, 'right', true),
    { x: 40, y: 49.5, width: 20, height: 1 },
  );
  const turned = aspectLockedResizeBounds(bar, 4, 0.2, 30);
  assert.ok(Math.abs(turned.width / turned.height - 20) < 0.01, JSON.stringify(turned));
  // A tall thin layer floors on its width the same way, and
  // the held corner of a top-left drag stays held at the floor.
  assert.deepEqual(
    aspectLockedResizeBounds({ x: 49, y: 30, width: 2, height: 40 }, 0.2, 4),
    { x: 49, y: 30, width: 1, height: 20 },
  );
  assert.deepEqual(
    aspectLockedResizeBounds(bar, 4, 0.2, 0, 16 / 9, 'top-left'),
    { x: 50, y: 50, width: 20, height: 1 },
  );
  // A generated hair line already below the floor never grows
  // under Shift; the locked shrink holds its size, and a
  // locked grow keeps its proportion below the floor too.
  const hair = { x: 30, y: 49.75, width: 40, height: 0.5 };
  assert.deepEqual(aspectLockedResizeBounds(hair, 4, 0.05), { x: 30, y: 49.75, width: 40, height: 0.5 });
  assert.deepEqual(aspectLockedResizeBounds(hair, 48, 0.6), { x: 30, y: 49.75, width: 48, height: 0.6 });
  assert.deepEqual(
    centreResizeBounds(hair, 4, 0.05, 0, 16 / 9, 'bottom-right', true),
    { x: 30, y: 49.75, width: 40, height: 0.5 },
  );
  // Above the floor nothing changes, and free resize keeps
  // its per-axis floor exactly as before.
  assert.deepEqual(
    aspectLockedResizeBounds({ x: 20, y: 30, width: 40, height: 20 }, 20, 10),
    { x: 20, y: 30, width: 20, height: 10 },
  );
  assert.deepEqual(resizeElementBounds(bar, 4, 0.2), { x: 30, y: 49, width: 4, height: 1 });
});

test('owner verdict: every corner resizes, opposite corner held, caps read the dragged side', () => {
  // Only a bottom-right handle existed, so a layer could only
  // grow right/down; growing it to the left with the right edge
  // held meant drag-left, resize, nudge back. A grow-left
  // request ran the right edge from 90 to the frame edge.
  const orig = { x: 60, y: 55, width: 30, height: 25 };
  // Top-left drag: bottom-right corner (90, 80) held exactly.
  assert.deepEqual(
    resizeElementBounds(orig, 50, 40, 0, 16 / 9, 'top-left'),
    { x: 40, y: 40, width: 50, height: 40 },
  );
  // Top-right drag: bottom-left held; bottom-left: top-right held.
  assert.deepEqual(
    resizeElementBounds(orig, 35, 40, 0, 16 / 9, 'top-right'),
    { x: 60, y: 40, width: 35, height: 40 },
  );
  assert.deepEqual(
    resizeElementBounds(orig, 50, 30, 0, 16 / 9, 'bottom-left'),
    { x: 40, y: 55, width: 50, height: 30 },
  );
  // Caps read the side being dragged: top-left growth stops at
  // the left/top frame edges (90 wide, 80 tall from the held
  // corner), never past them.
  assert.deepEqual(
    resizeElementBounds(orig, 200, 200, 0, 16 / 9, 'top-left'),
    { x: 0, y: 0, width: 90, height: 80 },
  );
  // Shrink from top-left moves x/y in, held corner still fixed.
  assert.deepEqual(
    resizeElementBounds(orig, 10, 5, 0, 16 / 9, 'top-left'),
    { x: 80, y: 75, width: 10, height: 5 },
  );
  // Pointer delta signs flip for left/top handles, rotated too:
  // dragging the top-left handle up-left grows the layer.
  assert.deepEqual(resizeDeltaForRotation(-4, -3, 0, 16 / 9, 'top-left'), { dw: 4, dh: 3 });
  assert.deepEqual(resizeDeltaForRotation(4, -3, 0, 16 / 9, 'top-right'), { dw: 4, dh: 3 });
  const turned = resizeDeltaForRotation(0, -10, 90, 16 / 9, 'top-left');
  assert.ok(Math.abs(turned.dw - 5.625) < 0.001 && Math.abs(turned.dh) < 0.001, JSON.stringify(turned));
  // Rotated top-left drag keeps the drawn bottom-right corner
  // at the same stage point and stops at the visual frame edge.
  const aspect = 16 / 9;
  const bar = { x: 30, y: 45, width: 20, height: 10 };
  const grown = resizeElementBounds(bar, 80, 10, 90, aspect, 'top-left');
  const pos = anchoredResizePosition(bar, grown.width, grown.height, 90, aspect, 'top-left');
  const visual = elementVisualSize({ width: grown.width, height: grown.height, rotation: 90 }, aspect);
  const visualTop = pos.y + grown.height / 2 - visual.height / 2;
  assert.ok(visualTop >= -0.05 && visualTop < 0.1, JSON.stringify({ grown, pos, visualTop }));
  assert.ok(grown.width > 20, JSON.stringify(grown));
  // Shift-lock from top-left keeps shape and the held corner,
  // including when the frame edge shrinks the scale.
  assert.deepEqual(
    aspectLockedResizeBounds({ x: 60, y: 55, width: 40, height: 20 }, 60, 22, 0, aspect, 'top-left'),
    { x: 40, y: 45, width: 60, height: 30 },
  );
  assert.deepEqual(
    aspectLockedResizeBounds({ x: 60, y: 55, width: 40, height: 20 }, 200, 100, 0, aspect, 'top-left'),
    { x: 0, y: 25, width: 100, height: 50 },
  );
  // Bottom-right default is byte-identical to before.
  assert.deepEqual(resizeElementBounds(orig, 35, 30), { x: 60, y: 55, width: 35, height: 30 });
  assert.deepEqual(anchoredResizePosition(orig, 35, 30, 0), { x: 60, y: 55 });
});

test('owner verdict: edge handles resize one axis, opposite edge held, Shift scales from the edge', () => {
  // Resize handles sat only on the four corners, so changing
  // one axis meant dragging a corner perfectly straight: a
  // mostly-sideways widen drag with a little downward drift
  // grew the height too (30x25 widened by 20 came out 50x28).
  const orig = { x: 20, y: 40, width: 30, height: 25 };
  // Each edge moves only its own axis, opposite edge held,
  // whatever size the other axis asks for.
  assert.deepEqual(
    resizeElementBounds(orig, 50, 99, 0, 16 / 9, 'right'),
    { x: 20, y: 40, width: 50, height: 25 },
  );
  assert.deepEqual(
    resizeElementBounds(orig, 50, 99, 0, 16 / 9, 'left'),
    { x: 0, y: 40, width: 50, height: 25 },
  );
  assert.deepEqual(
    resizeElementBounds(orig, 99, 50, 0, 16 / 9, 'top'),
    { x: 20, y: 15, width: 30, height: 50 },
  );
  assert.deepEqual(
    resizeElementBounds(orig, 99, 50, 0, 16 / 9, 'bottom'),
    { x: 20, y: 40, width: 30, height: 50 },
  );
  // Caps read the dragged side: left growth stops at the left
  // frame edge (right edge 50 held), top at the top (bottom 65
  // held), bottom at the bottom frame edge.
  assert.deepEqual(
    resizeElementBounds(orig, 200, 25, 0, 16 / 9, 'left'),
    { x: 0, y: 40, width: 50, height: 25 },
  );
  assert.deepEqual(
    resizeElementBounds(orig, 30, 200, 0, 16 / 9, 'top'),
    { x: 20, y: 0, width: 30, height: 65 },
  );
  assert.deepEqual(
    resizeElementBounds(orig, 30, 200, 0, 16 / 9, 'bottom'),
    { x: 20, y: 40, width: 30, height: 60 },
  );
  // Pointer drift across the drag cannot touch the other axis,
  // and a rotated edge handle still grows along its own axis.
  assert.deepEqual(resizeDeltaForRotation(20, 3, 0, 16 / 9, 'right'), { dw: 20, dh: 0 });
  assert.deepEqual(resizeDeltaForRotation(-20, 3, 0, 16 / 9, 'left'), { dw: 20, dh: 0 });
  assert.deepEqual(resizeDeltaForRotation(3, -20, 0, 16 / 9, 'top'), { dw: 0, dh: 20 });
  assert.deepEqual(resizeDeltaForRotation(3, 20, 0, 16 / 9, 'bottom'), { dw: 0, dh: 20 });
  const turned = resizeDeltaForRotation(0, 10, 90, 16 / 9, 'right');
  assert.ok(Math.abs(turned.dw - 5.625) < 0.001 && turned.dh === 0, JSON.stringify(turned));
  // Shift on an edge scales from the opposite edge, the other
  // axis growing symmetrically about its centre.
  assert.deepEqual(
    aspectLockedResizeBounds({ x: 20, y: 40, width: 40, height: 20 }, 60, 20, 0, 16 / 9, 'right'),
    { x: 20, y: 35, width: 60, height: 30 },
  );
  assert.deepEqual(
    aspectLockedResizeBounds({ x: 40, y: 20, width: 20, height: 40 }, 20, 60, 0, 16 / 9, 'top'),
    { x: 35, y: 0, width: 30, height: 60 },
  );
  assert.deepEqual(
    aspectLockedResizeBounds({ x: 40, y: 40, width: 40, height: 20 }, 20, 20, 0, 16 / 9, 'left'),
    { x: 60, y: 45, width: 20, height: 10 },
  );
  // The centred axis caps the scale when it runs out of room
  // first: centre y=20 allows height 40 at most, so the scale
  // stops at 2 even though the dragged side had room for more.
  assert.deepEqual(
    aspectLockedResizeBounds({ x: 10, y: 10, width: 40, height: 20 }, 200, 20, 0, 16 / 9, 'right'),
    { x: 10, y: 0, width: 80, height: 40 },
  );
  // A backdrop scaled from its right edge still covers.
  assert.deepEqual(
    aspectLockedResizeBounds({ x: 0, y: 0, width: 100, height: 100 }, 102, 100, 0, 16 / 9, 'right'),
    { x: 0, y: -1, width: 102, height: 102 },
  );
  // Rotated edge drag stops at the visual frame edge, height
  // untouched: the 90° bar grows along its visual length until
  // the visual box spans the frame height.
  const aspect = 16 / 9;
  const bar = { x: 30, y: 45, width: 20, height: 10 };
  const grown = resizeElementBounds(bar, 80, 99, 90, aspect, 'right');
  assert.equal(grown.height, 10);
  // The held left-edge midpoint sits at visual top 32.22, so
  // growth stops when the visual bottom reaches the frame:
  // width 38.13, not the 56 a centre-held grow would allow.
  assert.ok(Math.abs(grown.width - 38.13) < 0.05, JSON.stringify(grown));
  const pos = anchoredResizePosition(bar, grown.width, grown.height, 90, aspect, 'right');
  const visual = elementVisualSize({ width: grown.width, height: grown.height, rotation: 90 }, aspect);
  const visualTop = pos.y + grown.height / 2 - visual.height / 2;
  assert.ok(Math.abs(visualTop - 32.22) < 0.05 && visualTop + visual.height <= 100.05,
    JSON.stringify({ grown, pos, visualTop, visual }));
  // Shift on a rotated edge keeps the ratio and the visual cap.
  const scaled = aspectLockedResizeBounds(bar, 80, 10, 90, aspect, 'right');
  assert.ok(Math.abs(scaled.width / scaled.height - 2) < 0.01, JSON.stringify(scaled));
  const scaledVisual = elementVisualSize(
    { width: scaled.width, height: scaled.height, rotation: 90 }, aspect);
  const scaledTop = scaled.y + scaled.height / 2 - scaledVisual.height / 2;
  assert.ok(scaledTop >= -0.05 && scaledTop + scaledVisual.height <= 100.05,
    JSON.stringify({ scaled, scaledTop, scaledVisual }));
});

test('owner verdict: rotating keeps the visual box in frame, bleed and backdrop preserved', () => {
  // The rotation slider changed only the angle: a 60x10 bar
  // turned 90° cropped top and bottom (visual -3..103), and an
  // object near an edge rotated out of the frame, while every
  // other placement path kept the box she sees inside.
  const aspect = 16 / 9;
  const box = (
    el: { x: number; y: number; width: number; height: number },
    patch: { x: number; y: number; rotation: number },
    ratio = aspect,
  ) => {
    const visual = elementVisualSize({ width: el.width, height: el.height, rotation: patch.rotation }, ratio);
    return {
      left: patch.x + el.width / 2 - visual.width / 2,
      right: patch.x + el.width / 2 + visual.width / 2,
      top: patch.y + el.height / 2 - visual.height / 2,
      bottom: patch.y + el.height / 2 + visual.height / 2,
    };
  };
  // Bar rotated 90°: visual box is frame-tall, so it covers
  // top to bottom instead of cropping at both ends; centre x
  // is untouched because that axis never crossed an edge.
  const bar = { x: 20, y: 45, width: 60, height: 10, rotation: 0 };
  const turned = rotateElementPatch(bar, 90, aspect);
  const turnedBox = box(bar, turned);
  assert.ok(turnedBox.top <= 0.05 && turnedBox.bottom >= 99.95, JSON.stringify(turnedBox));
  assert.equal(turned.x, 20);
  // Object near the right/bottom edges slides the minimum
  // needed to stay inside, at 16:9 and in a vertical project.
  for (const ratio of [aspect, 9 / 16, 1]) {
    const obj = { x: 72, y: 72, width: 25, height: 20, rotation: 0 };
    const patch = rotateElementPatch(obj, 45, ratio);
    const b = box(obj, patch, ratio);
    assert.ok(b.left >= -0.05 && b.right <= 100.05 && b.top >= -0.05 && b.bottom <= 100.05,
      `${ratio} ${JSON.stringify(b)}`);
    assert.ok(patch.x < obj.x || patch.y < obj.y, JSON.stringify(patch));
  }
  // A layer with room to turn does not move at all, and
  // rotating back to 0 restores the exact placement.
  const free = { x: 40, y: 40, width: 20, height: 15, rotation: 0 };
  assert.deepEqual(rotateElementPatch(free, 30, aspect), { x: 40, y: 40, rotation: 30 });
  assert.deepEqual(
    rotateElementPatch({ ...free, rotation: 30 }, 0, aspect),
    { x: 40, y: 40, rotation: 0 },
  );
  // A bleed placement she made keeps its bleed amount: the
  // bar already crosses the right edge by 5, so turning it
  // does not jump it back inside or push it further out.
  const bleed = { x: 45, y: 45, width: 60, height: 10, rotation: 0 };
  const bleedPatch = rotateElementPatch(bleed, 20, aspect);
  const bleedBox = box(bleed, bleedPatch);
  assert.ok(bleedBox.right > 100 && bleedBox.right <= 105.05, JSON.stringify(bleedBox));
  assert.ok(bleedBox.top >= -0.05 && bleedBox.bottom <= 100.05, JSON.stringify(bleedBox));
  // A frame-covering layer scales up about its centre when
  // turned, so its corners still cover the frame (the exact
  // coverage judgement has its own guard test below); a
  // 100-wide ground band keeps covering horizontally while its
  // visual height is kept in frame.
  const turnedBackdrop = rotateElementPatch({ x: 0, y: 0, width: 100, height: 100, rotation: 0 }, 15, aspect);
  assert.equal(turnedBackdrop.rotation, 15);
  assert.ok((turnedBackdrop.width ?? 0) > 140, JSON.stringify(turnedBackdrop));
  assert.ok(Math.abs(turnedBackdrop.x + (turnedBackdrop.width ?? 0) / 2 - 50) < 0.01);
  const band = { x: 0, y: 88, width: 100, height: 12, rotation: 0 };
  const bandPatch = rotateElementPatch(band, 10, aspect);
  assert.equal(bandPatch.x, 0);
  const bandBox = box(band, bandPatch);
  assert.ok(bandBox.top >= -0.05 && bandBox.bottom <= 100.05, JSON.stringify(bandBox));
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

test('owner verdict: drag snaps to margin, frame edge and neighbour layers, not only centre', () => {
  // The magnet knew only the centre axis: a layer dragged near
  // the align margin (6/94), the frame edge or another layer
  // landed a fraction off with no guide, so resting two objects
  // flush or on the Inspector's own margin was guesswork.
  const near = (x: number, y: number, w = 20, h = 20) => snapPosition(x, y, w, h);
  assert.deepEqual([near(7.5, 30).x, near(7.5, 30).guideX], [6, 6]);
  assert.deepEqual([near(72.5, 30).x, near(72.5, 30).guideX], [74, 94]);
  assert.deepEqual([near(30, 7.5).y, near(30, 7.5).guideY], [6, 6]);
  assert.deepEqual([near(30, 72.5).y, near(30, 72.5).guideY], [74, 94]);
  assert.deepEqual([near(1.2, 30).x, near(1.2, 30).guideX], [0, 0]);
  assert.deepEqual([near(78.8, 30).x, near(78.8, 30).guideX], [80, 100]);
  // Centre snap is unchanged, and the nearest candidate wins.
  assert.deepEqual([near(39.5, 30).x, near(39.5, 30).guideX], [40, 50]);
  assert.equal(near(4.6, 30).x, 6);
  assert.equal(near(1, 30).x, 0);
  // Beyond the threshold nothing pulls: it rests where dropped.
  const free = near(3, 30);
  assert.deepEqual([free.x, free.snappedX, free.guideX], [3, false, null]);
  // A neighbour lends its edges and centre as lines: flush
  // against its left edge, centred on its centre, resting on
  // its top edge.
  const neighbour = { x: [60, 70, 80], y: [40, 50, 60] };
  const flush = snapPosition(58.8, 30, 20, 20, 2.2, undefined, 0, 16 / 9, neighbour);
  assert.deepEqual([flush.x, flush.guideX], [60, 60]);
  const centred = snapPosition(54.4, 30, 30, 20, 2.2, undefined, 0, 16 / 9, neighbour);
  assert.deepEqual([centred.x, centred.guideX], [55, 70]);
  const resting = snapPosition(30, 18.8, 20, 20, 2.2, undefined, 0, 16 / 9, neighbour);
  assert.deepEqual([resting.y, resting.guideY], [20, 40]);
  // A rotated layer snaps by the visual edge she sees.
  const aspect = 16 / 9;
  const bar = { width: 30, height: 10, rotation: 90 };
  const vs = elementVisualSize(bar, aspect);
  const rotated = snapPosition(
    7.4 - (bar.width - vs.width) / 2, 30, bar.width, bar.height, 2.2, undefined, 90, aspect
  );
  assert.equal(rotated.guideX, 6);
  assert.ok(Math.abs(rotated.x + (bar.width - vs.width) / 2 - 6) < 0.01);
  // A frame-covering layer never snaps; it only moves within
  // its overscan, and no guide is drawn for it.
  const backdrop = snapPosition(5, 3, 100, 100);
  assert.deepEqual([backdrop.x, backdrop.y, backdrop.guideX, backdrop.guideY], [0, 0, null, null]);
  assert.equal(snapPosition(6, 40, 100, 51).guideX, null);
  // When the clamp moves a layer off its guide, the guide is
  // gone rather than drawn where nothing rests.
  const clampedOff = snapPosition(95, 30, 20, 20, 2.2, { x: 85, y: 30 });
  assert.deepEqual([clampedOff.x, clampedOff.snappedX, clampedOff.guideX], [85, false, null]);
});

test('owner verdict: Alt resize grows from the centre, Shift+Alt keeps shape about it', () => {
  // A centred layer could only grow right and down: 30x20 at
  // centre 50,50 resized to 50x30 ended centred at 60,55, so
  // keeping it centred meant resize, drag back, nudge. Alt
  // grows both sides at once and the centre never moves.
  const orig = { x: 35, y: 40, width: 30, height: 20 };
  assert.deepEqual(
    centreResizeBounds(orig, 50, 30),
    { x: 25, y: 35, width: 50, height: 30 },
  );
  // Shrink about the centre too, from any corner.
  assert.deepEqual(
    centreResizeBounds(orig, 10, 10, 0, 16 / 9, 'top-left'),
    { x: 45, y: 45, width: 10, height: 10 },
  );
  // Growth stops where the first side reaches the frame: a
  // centre at x=80 allows width 40 at most, however far the
  // drag asks, and the centre stays at 80.
  assert.deepEqual(
    centreResizeBounds({ x: 65, y: 40, width: 30, height: 20 }, 90, 20),
    { x: 60, y: 40, width: 40, height: 20 },
  );
  // A bleed side cannot grow further out but can shrink: the
  // layer already crosses the left edge, so width holds at 30
  // while height still grows about its centre.
  assert.deepEqual(
    centreResizeBounds({ x: -10, y: 40, width: 30, height: 20 }, 60, 40),
    { x: -10, y: 30, width: 30, height: 40 },
  );
  assert.deepEqual(
    centreResizeBounds({ x: -10, y: 40, width: 30, height: 20 }, 10, 20),
    { x: 0, y: 40, width: 10, height: 20 },
  );
  // Alt on an edge handle grows only that axis, symmetrically;
  // the other axis and both centres are untouched.
  assert.deepEqual(
    centreResizeBounds(orig, 60, 99, 0, 16 / 9, 'right'),
    { x: 20, y: 40, width: 60, height: 20 },
  );
  // Shift+Alt keeps the shape about the centre, from a corner
  // and from an edge (dragged axis sets the scale).
  assert.deepEqual(
    centreResizeBounds({ x: 30, y: 40, width: 40, height: 20 }, 60, 22, 0, 16 / 9, 'bottom-right', true),
    { x: 20, y: 35, width: 60, height: 30 },
  );
  assert.deepEqual(
    centreResizeBounds({ x: 30, y: 40, width: 40, height: 20 }, 60, 20, 0, 16 / 9, 'right', true),
    { x: 20, y: 35, width: 60, height: 30 },
  );
  // The cap shrinks the scale uniformly instead of breaking
  // the ratio: centre y=20 allows height 40, so scale stops
  // at 2 even though the width had room.
  assert.deepEqual(
    centreResizeBounds({ x: 30, y: 10, width: 40, height: 20 }, 200, 20, 0, 16 / 9, 'right', true),
    { x: 10, y: 0, width: 80, height: 40 },
  );
  // A backdrop grown from its centre still covers the frame.
  assert.deepEqual(
    centreResizeBounds({ x: 0, y: 0, width: 100, height: 100 }, 110, 110),
    { x: -5, y: -5, width: 110, height: 110 },
  );
  // Rotated: the visual box grows about the same centre and
  // stops at the visual frame edge — the 90° bar centred at
  // 50,50 grows along its visual length until the visual box
  // spans the frame height, centre unmoved.
  const aspect = 16 / 9;
  const bar = { x: 40, y: 45, width: 20, height: 10 };
  const grown = centreResizeBounds(bar, 80, 10, 90, aspect, 'right');
  assert.equal(grown.height, 10);
  assert.ok(Math.abs(grown.x + grown.width / 2 - 50) < 0.01, JSON.stringify(grown));
  assert.ok(Math.abs(grown.y + grown.height / 2 - 50) < 0.01, JSON.stringify(grown));
  const visual = elementVisualSize({ width: grown.width, height: grown.height, rotation: 90 }, aspect);
  assert.ok(Math.abs(visual.height - 100) < 0.1, JSON.stringify({ grown, visual }));
  // Without Alt the free resize is unchanged.
  assert.deepEqual(
    resizeElementBounds(orig, 50, 30),
    { x: 35, y: 40, width: 50, height: 30 },
  );
});

test('owner verdict: resize drag snaps its edge to margin, frame edge and neighbours', () => {
  // A move drag snapped to the 6/94 margin, the frame edge
  // and a neighbour layer's line, but a resize drag knew none
  // of them: the dragged edge stopped a fraction short of
  // wherever she was aiming, with no guide.
  const aspect = 16 / 9;
  // Right edge dragged to 92.5 rests on the 94 margin; to
  // 98.5 it rests on the frame edge itself.
  assert.deepEqual(
    snapResizeBounds({ x: 60, y: 40, width: 20, height: 20 }, 32.5, 20, 0, aspect, 'bottom-right'),
    { x: 60, y: 40, width: 34, height: 20, guideX: 94, guideY: null, guidesX: [94], guidesY: [] },
  );
  assert.deepEqual(
    snapResizeBounds({ x: 60, y: 40, width: 20, height: 20 }, 38.5, 20, 0, aspect, 'right'),
    { x: 60, y: 40, width: 40, height: 20, guideX: 100, guideY: null, guidesX: [100], guidesY: [] },
  );
  // Left edge dragged to 7.5 rests on the 6 margin, the
  // anchored right edge unmoved; bottom edge mirrors it.
  assert.deepEqual(
    snapResizeBounds({ x: 20, y: 40, width: 20, height: 20 }, 32.5, 20, 0, aspect, 'bottom-left'),
    { x: 6, y: 40, width: 34, height: 20, guideX: 6, guideY: null, guidesX: [6], guidesY: [] },
  );
  assert.deepEqual(
    snapResizeBounds({ x: 40, y: 60, width: 20, height: 20 }, 20, 32.5, 0, aspect, 'bottom'),
    { x: 40, y: 60, width: 20, height: 34, guideX: null, guideY: 94, guidesX: [], guidesY: [94] },
  );
  // A neighbour layer's line takes the dragged edge flush.
  assert.deepEqual(
    snapResizeBounds(
      { x: 40, y: 40, width: 20, height: 20 }, 38.6, 20, 0, aspect, 'right',
      { guides: { x: [80] } },
    ),
    { x: 40, y: 40, width: 40, height: 20, guideX: 80, guideY: null, guidesX: [80], guidesY: [] },
  );
  // Outside the threshold the edge rests where she left it,
  // and an edge handle never snaps the axis it does not drag.
  assert.deepEqual(
    snapResizeBounds({ x: 60, y: 40, width: 20, height: 20 }, 30, 20, 0, aspect, 'right'),
    { x: 60, y: 40, width: 30, height: 20, guideX: null, guideY: null, guidesX: [], guidesY: [] },
  );
  assert.deepEqual(
    snapResizeBounds({ x: 40, y: 60, width: 20, height: 20 }, 99, 32.5, 0, aspect, 'bottom'),
    { x: 40, y: 60, width: 20, height: 34, guideX: null, guideY: 94, guidesX: [], guidesY: [94] },
  );
  // A free corner can rest on both guides at once.
  assert.deepEqual(
    snapResizeBounds({ x: 60, y: 60, width: 20, height: 20 }, 32.5, 32.5, 0, aspect, 'bottom-right'),
    { x: 60, y: 60, width: 34, height: 34, guideX: 94, guideY: 94, guidesX: [94], guidesY: [94] },
  );
  // Shift keeps the shape while the edge snaps: the width
  // rests on 94 and the height follows the same scale.
  assert.deepEqual(
    snapResizeBounds(
      { x: 30, y: 40, width: 40, height: 20 }, 62.5, 20, 0, aspect, 'right',
      { lockAspect: true },
    ),
    { x: 30, y: 34, width: 64, height: 32, guideX: 94, guideY: null, guidesX: [94], guidesY: [] },
  );
  // Shift on an edge handle scales the other axis
  // symmetrically, and that axis's edges can snap too.
  assert.deepEqual(
    snapResizeBounds(
      { x: 30, y: 40, width: 40, height: 20 }, 40, 43, 0, aspect, 'bottom',
      { lockAspect: true },
    ),
    { x: 6, y: 40, width: 88, height: 44, guideX: 6, guideY: null, guidesX: [6, 94], guidesY: [] },
  );
  // Alt grows from the centre and both edges land on the
  // margins together, centre unmoved; Shift+Alt keeps the
  // shape about that centre while it snaps.
  assert.deepEqual(
    snapResizeBounds(
      { x: 35, y: 40, width: 30, height: 20 }, 86, 20, 0, aspect, 'right',
      { centre: true },
    ),
    { x: 6, y: 40, width: 88, height: 20, guideX: 6, guideY: null, guidesX: [6, 94], guidesY: [] },
  );
  assert.deepEqual(
    snapResizeBounds(
      { x: 30, y: 40, width: 40, height: 20 }, 86, 20, 0, aspect, 'right',
      { centre: true, lockAspect: true },
    ),
    { x: 6, y: 28, width: 88, height: 44, guideX: 6, guideY: null, guidesX: [6, 94], guidesY: [] },
  );
  // A frame-covering layer is never pulled to a guide inside
  // the frame, so resizing a backdrop cannot bare the ground.
  assert.deepEqual(
    snapResizeBounds(
      { x: 0, y: 0, width: 100, height: 100 }, 98, 100, 0, aspect, 'right',
      { guides: { x: [98] } },
    ),
    { x: 0, y: 0, width: 98, height: 100, guideX: null, guideY: null, guidesX: [], guidesY: [] },
  );
  // The cap wins over the magnet: a pointer dragged past the
  // frame rests on the frame edge with its guide, not on a
  // neighbour line the capped edge never reaches.
  assert.deepEqual(
    snapResizeBounds(
      { x: 60, y: 40, width: 20, height: 20 }, 50, 20, 0, aspect, 'right',
      { guides: { x: [99] } },
    ),
    { x: 60, y: 40, width: 40, height: 20, guideX: 100, guideY: null, guidesX: [100], guidesY: [] },
  );
  // A rotated layer whose visual edges are all outside the
  // threshold resizes exactly as the free rule already did.
  const rotated = snapResizeBounds(
    { x: 40, y: 40, width: 20, height: 20 }, 32.5, 20, 30, aspect, 'right',
  );
  assert.equal(rotated.guideX, null);
  assert.equal(rotated.guideY, null);
  assert.deepEqual(
    { width: rotated.width, height: rotated.height },
    { width: 32.5, height: 20 },
  );
});

test('owner verdict: resize snap guides mark every resting edge, not only the winning one', () => {
  // Alt grows both sides at once, and both edges can land on
  // a guide together — but only one line was drawn, so a
  // layer resting centred between the two margins looked
  // like it merely touched one of them.
  const aspect = 16 / 9;
  // Alt corner: all four moving edges rest on the margins.
  assert.deepEqual(
    snapResizeBounds(
      { x: 35, y: 40, width: 30, height: 20 }, 86, 86, 0, aspect, 'bottom-right',
      { centre: true },
    ),
    {
      x: 6, y: 6, width: 88, height: 88,
      guideX: 6, guideY: 6, guidesX: [6, 94], guidesY: [6, 94],
    },
  );
  // Alt between two neighbour lines rests on both of them.
  assert.deepEqual(
    snapResizeBounds(
      { x: 35, y: 40, width: 30, height: 20 }, 58.6, 20, 0, aspect, 'right',
      { centre: true, guides: { x: [20, 80] } },
    ),
    {
      x: 20, y: 40, width: 60, height: 20,
      guideX: 20, guideY: null, guidesX: [20, 80], guidesY: [],
    },
  );
  // Only one side resting marks only that side: centre x=40
  // snapped to the near margin leaves the far edge at 74.
  assert.deepEqual(
    snapResizeBounds(
      { x: 25, y: 40, width: 30, height: 20 }, 66, 20, 0, aspect, 'right',
      { centre: true },
    ),
    {
      x: 6, y: 40, width: 68, height: 20,
      guideX: 6, guideY: null, guidesX: [6], guidesY: [],
    },
  );
  // An anchored edge already on the margin lends no guide:
  // only the dragged edge that snapped is marked.
  assert.deepEqual(
    snapResizeBounds({ x: 6, y: 40, width: 20, height: 20 }, 86.5, 20, 0, aspect, 'right'),
    {
      x: 6, y: 40, width: 88, height: 20,
      guideX: 94, guideY: null, guidesX: [94], guidesY: [],
    },
  );
  // A rotated Alt drag whose visual edges are all outside
  // the threshold marks nothing.
  const rotated = snapResizeBounds(
    { x: 35, y: 40, width: 30, height: 20 }, 86, 20, 30, aspect, 'right',
    { centre: true },
  );
  assert.deepEqual(rotated.guidesX, []);
  assert.deepEqual(rotated.guidesY, []);
});

test('owner verdict: rotated resize snaps its visual edge to margin, frame edge and neighbours', () => {
  // Move drags, align and the resize cap all read the
  // visual box of a rotated layer, but a resize drag never
  // snapped: a bottom-right drag leaving the visual right
  // edge at 92.3 rested there, inside the magnet's reach
  // of the 94 margin, with no guide.
  const aspect = 16 / 9;
  const visualEdges = (
    bounds: { x: number; y: number; width: number; height: number },
    rotation: number,
  ) => {
    const visual = elementVisualSize(
      { width: bounds.width, height: bounds.height, rotation }, aspect
    );
    const cx = bounds.x + bounds.width / 2;
    const cy = bounds.y + bounds.height / 2;
    return {
      left: cx - visual.width / 2,
      right: cx + visual.width / 2,
      top: cy - visual.height / 2,
      bottom: cy + visual.height / 2,
    };
  };
  const near = (actual: number, expected: number) =>
    assert.ok(Math.abs(actual - expected) <= 0.02, `${actual} !~= ${expected}`);

  // Bottom-right at 30°: the visual right edge rests on
  // the 94 margin, the height she dragged unchanged.
  const corner = snapResizeBounds(
    { x: 60, y: 40, width: 20, height: 20 }, 32.5, 32.5, 30, aspect, 'bottom-right',
  );
  assert.deepEqual(corner.guidesX, [94]);
  assert.deepEqual(corner.guidesY, []);
  near(visualEdges(corner, 30).right, 94);
  assert.equal(corner.height, 32.5);

  // A free corner can rest on both margins at once, the
  // two sizes solved together so neither snap knocks the
  // other off its line.
  const both = snapResizeBounds(
    { x: 60, y: 40, width: 20, height: 20 }, 33, 36, 30, aspect, 'bottom-right',
  );
  assert.deepEqual(both.guidesX, [94]);
  assert.deepEqual(both.guidesY, [94]);
  near(visualEdges(both, 30).right, 94);
  near(visualEdges(both, 30).bottom, 94);

  // A 90° bar grown along its length snaps its visual
  // bottom to the margin; its side edges do not move with
  // the size and lend no guide.
  const bar = snapResizeBounds(
    { x: 40, y: 45, width: 20, height: 10 }, 35, 10, 90, aspect, 'right',
  );
  assert.deepEqual(bar.guidesX, []);
  assert.deepEqual(bar.guidesY, [94]);
  near(visualEdges(bar, 90).bottom, 94);
  near(visualEdges(bar, 90).left, 47.19);

  // A neighbour layer's line takes the visual edge flush.
  const neighbour = snapResizeBounds(
    { x: 40, y: 40, width: 20, height: 20 }, 32.5, 20, 30, aspect, 'right',
    { guides: { x: [72] } },
  );
  assert.deepEqual(neighbour.guidesX, [72]);
  near(visualEdges(neighbour, 30).right, 72);

  // Alt grows from the centre and both visual edges land
  // on the two margins together, centre unmoved.
  const centred = snapResizeBounds(
    { x: 35, y: 45, width: 30, height: 10 }, 96, 10, 30, aspect, 'right',
    { centre: true },
  );
  assert.deepEqual(centred.guidesX, [6, 94]);
  near(centred.x + centred.width / 2, 50);
  near(centred.y + centred.height / 2, 50);
  near(visualEdges(centred, 30).left, 6);
  near(visualEdges(centred, 30).right, 94);

  // Shift keeps the shape while the visual edge snaps.
  const shifted = snapResizeBounds(
    { x: 30, y: 40, width: 40, height: 20 }, 56, 20, 30, aspect, 'right',
    { lockAspect: true },
  );
  assert.deepEqual(shifted.guidesY, [94]);
  near(visualEdges(shifted, 30).bottom, 94);
  near(shifted.width / shifted.height, 2);

  // The cap wins over the magnet: dragged past the frame,
  // the visual bottom rests on the frame edge with its
  // guide, not on a neighbour line inside it.
  const capped = snapResizeBounds(
    { x: 60, y: 40, width: 20, height: 20 }, 80, 80, 30, aspect, 'bottom-right',
    { guides: { x: [99], y: [99] } },
  );
  assert.deepEqual(capped.guidesX, []);
  assert.deepEqual(capped.guidesY, [100]);
  near(visualEdges(capped, 30).bottom, 100);

  // An edge the size change does not move lends no guide,
  // however exactly it sits on the margin: this 90° bar's
  // visual left edge is at 6 before and after the drag.
  const stationary = snapResizeBounds(
    { x: -1.19, y: 45, width: 20, height: 10 }, 30, 10, 90, aspect, 'right',
  );
  near(visualEdges(stationary, 90).left, 6);
  assert.deepEqual(stationary.guidesX, []);
  assert.deepEqual(stationary.guidesY, []);

  // A frame-covering rotated layer never snaps, so
  // resizing a backdrop she turned cannot bare the frame.
  const backdrop = snapResizeBounds(
    { x: 0, y: 0, width: 100, height: 100 }, 98, 100, 15, aspect, 'right',
    { guides: { x: [98] } },
  );
  assert.equal(backdrop.width, 98);
  assert.equal(backdrop.height, 100);
  assert.deepEqual(backdrop.guidesX, []);
  assert.deepEqual(backdrop.guidesY, []);
});

test('owner verdict: drag snaps to equal spacing between two neighbours in the same row', () => {
  // Move drags snapped to margins, frame edges and a
  // neighbour's edge/centre, but not to equal spacing:
  // dragged between two layers, this one stopped at 37.4
  // with gaps of 11.4 and 8.6 and no guide, so resting it
  // with the same gap on both sides was guesswork by eye.
  const aspect = 16 / 9;
  const rowBoxes = [
    { start: 6, end: 26, crossStart: 40, crossEnd: 60 },
    { start: 64, end: 84, crossStart: 40, crossEnd: 60 },
  ];
  const rowGuides = {
    x: [6, 16, 26, 64, 74, 84], y: [40, 50, 60],
    boxes: { x: rowBoxes },
  };
  // 18 wide between 26 and 64 rests at 36, gap 10 each side,
  // guides marking both boundaries of both gaps.
  const between = snapPosition(37.4, 40, 18, 20, 2.2, undefined, 0, aspect, rowGuides);
  assert.equal(between.x, 36);
  assert.equal(between.x - 26, 64 - (between.x + 18));
  assert.deepEqual(between.guidesX, [26, 36, 54, 64]);
  assert.equal(between.guideX, 45);
  assert.equal(between.snappedX, true);
  // The same judgement down a column.
  const column = snapPosition(40, 37.4, 20, 18, 2.2, undefined, 0, aspect, {
    x: [40, 50, 60], y: [6, 16, 26, 64, 74, 84],
    boxes: { y: rowBoxes },
  });
  assert.equal(column.y, 36);
  assert.deepEqual(column.guidesY, [26, 36, 54, 64]);
  // Neighbours in a different row lend no spacing magnet:
  // a pair at the top of the frame must not pull a drag
  // happening at the bottom.
  const otherRow = snapPosition(37.4, 40, 18, 20, 2.2, undefined, 0, aspect, {
    boxes: { x: rowBoxes.map((box) => ({ ...box, crossStart: 0, crossEnd: 15 })) },
  });
  assert.deepEqual([otherRow.x, otherRow.snappedX, otherRow.guidesX], [37.4, false, []]);
  // Beyond the threshold it rests where she dropped it.
  const far = snapPosition(33, 40, 18, 20, 2.2, undefined, 0, aspect, rowGuides);
  assert.deepEqual([far.x, far.guideX, far.guidesX], [33, null, []]);
  // A layer wider than the room between the neighbours
  // gets no spacing candidate; ordinary anchor snap to a
  // neighbour line still works exactly as before.
  const tooWide = snapPosition(24, 40, 40, 20, 2.2, undefined, 0, aspect, rowGuides);
  assert.deepEqual(tooWide.guidesX, [64]);
  // An anchor snap nearer than the spacing rest still wins.
  // Between 26 and 48 the equal-gap rest for an 18-wide
  // layer is 28 (gap 2 each side): dragged to 26.6 the
  // flush anchor (0.6 away) beats spacing (1.4 away) and
  // it rests flush; dragged to 27.2 spacing is nearer and
  // it rests at 28.
  const tightGuides = {
    x: [6, 16, 26, 48, 58, 68], y: [40, 50, 60],
    boxes: {
      x: [
        { start: 6, end: 26, crossStart: 40, crossEnd: 60 },
        { start: 48, end: 68, crossStart: 40, crossEnd: 60 },
      ],
    },
  };
  const flush = snapPosition(26.6, 40, 18, 20, 2.2, undefined, 0, aspect, tightGuides);
  assert.deepEqual([flush.x, flush.guidesX], [26, [26]]);
  const spaced = snapPosition(27.2, 40, 18, 20, 2.2, undefined, 0, aspect, tightGuides);
  assert.deepEqual([spaced.x, spaced.guidesX], [28, [26, 28, 46, 48]]);
  // Overlapping neighbours lend no spacing: there is no
  // honest "between" when the pair already covers the room.
  const overlapped = snapPosition(37.4, 40, 18, 20, 2.2, undefined, 0, aspect, {
    boxes: {
      x: [
        { start: 6, end: 40, crossStart: 40, crossEnd: 60 },
        { start: 30, end: 84, crossStart: 40, crossEnd: 60 },
      ],
    },
  });
  assert.deepEqual([overlapped.x, overlapped.guidesX], [37.4, []]);
  // A rotated layer spaces by the visual box she sees: the
  // 90-degree bar's visual width is what must leave equal
  // gaps, not its unrotated width.
  const bar = { width: 30, height: 10, rotation: 90 };
  const vs = elementVisualSize(bar, aspect);
  const targetVisualStart = 26 + (38 - vs.width) / 2;
  const rotated = snapPosition(
    targetVisualStart + 1.4 - (bar.width - vs.width) / 2, 45,
    bar.width, bar.height, 2.2, undefined, 90, aspect,
    { boxes: { x: rowBoxes.map((box) => ({ ...box, crossStart: 40, crossEnd: 60 })) } },
  );
  assert.ok(
    Math.abs(rotated.x + (bar.width - vs.width) / 2 - targetVisualStart) < 0.01,
    JSON.stringify({ rotated, vs, targetVisualStart }),
  );
  assert.equal(rotated.guidesX.length, 4);
  // A frame-covering layer never spacing-snaps.
  const backdrop = snapPosition(5, 40, 100, 20, 2.2, undefined, 0, aspect, rowGuides);
  assert.deepEqual([backdrop.x, backdrop.guidesX], [0, []]);
});

test('owner verdict: drag repeats a neighbour pair gap and spaces evenly to the margin', () => {
  // Equal spacing only worked between two neighbours:
  // dragged beside a pair already sitting a gap apart, or
  // between the align margin and one neighbour, the layer
  // stopped wherever the pointer did — a row of three
  // evenly spaced, or one object centred in the space left
  // beside another, was guesswork by eye.
  const aspect = 16 / 9;
  const row = (boxes: Array<[number, number]>) => ({
    x: boxes.flatMap(([start, end]) => [start, (start + end) / 2, end]),
    y: [40, 50, 60],
    boxes: {
      x: boxes.map(([start, end]) => ({ start, end, crossStart: 40, crossEnd: 60 })),
    },
  });
  // Pair 6-26 and 36-56 sit gap 10 apart; an 18-wide third
  // dragged to 67.4 rests at 66, repeating the gap, guides
  // marking both gaps.
  const dupRight = snapPosition(67.4, 40, 18, 20, 2.2, undefined, 0, aspect,
    row([[6, 26], [36, 56]]));
  assert.deepEqual([dupRight.x, dupRight.guidesX], [66, [26, 36, 56, 66]]);
  assert.equal(dupRight.x - 56, 36 - 26);
  // The same judgement on the pair's other side, and down
  // a column.
  const dupLeft = snapPosition(17.4, 40, 18, 20, 2.2, undefined, 0, aspect,
    row([[44, 64], [74, 94]]));
  assert.deepEqual([dupLeft.x, dupLeft.guidesX], [16, [34, 44, 64, 74]]);
  const dupColumn = snapPosition(40, 67.4, 20, 18, 2.2, undefined, 0, aspect, {
    x: [40, 50, 60], y: [6, 16, 26, 36, 46, 56],
    boxes: {
      y: [
        { start: 6, end: 26, crossStart: 40, crossEnd: 60 },
        { start: 36, end: 56, crossStart: 40, crossEnd: 60 },
      ],
    },
  });
  assert.deepEqual([dupColumn.y, dupColumn.guidesY], [66, [26, 36, 56, 66]]);
  // Between the 6 margin and a neighbour at 64, an 18-wide
  // layer rests at 26 with gap 20 to each; mirrored at 94.
  const marginLeft = snapPosition(27.4, 40, 18, 20, 2.2, undefined, 0, aspect,
    row([[64, 84]]));
  assert.deepEqual([marginLeft.x, marginLeft.guidesX], [26, [6, 26, 44, 64]]);
  const marginRight = snapPosition(57.4, 40, 18, 20, 2.2, undefined, 0, aspect,
    row([[16, 36]]));
  assert.deepEqual([marginRight.x, marginRight.guidesX], [56, [36, 56, 74, 94]]);
  // A pair in a different row lends no duplicate magnet,
  // and beyond the threshold the layer rests where dropped.
  const otherRow = snapPosition(67.4, 40, 18, 20, 2.2, undefined, 0, aspect, {
    boxes: {
      x: [
        { start: 6, end: 26, crossStart: 0, crossEnd: 15 },
        { start: 36, end: 56, crossStart: 0, crossEnd: 15 },
      ],
    },
  });
  assert.deepEqual([otherRow.x, otherRow.guidesX], [67.4, []]);
  const far = snapPosition(62, 40, 18, 20, 2.2, undefined, 0, aspect,
    row([[6, 26], [36, 56]]));
  assert.deepEqual([far.x, far.guidesX], [62, []]);
  // A duplicate rest that would land on another layer in
  // the row lends nothing: pair gap 10 repeats to x=66,
  // but a third neighbour already sits at 70-90.
  const blocked = snapPosition(67.4, 40, 18, 20, 2.2, undefined, 0, aspect,
    row([[6, 26], [36, 56], [70, 90]]));
  assert.deepEqual([blocked.x, blocked.guidesX], [67.4, []]);
  // A duplicate rest partly outside the frame lends
  // nothing either: pair 52-68 and 78-94, gap 10, repeats
  // to x=104.
  const outside = snapPosition(85, 40, 18, 20, 2.2, undefined, 0, aspect,
    row([[52, 68], [78, 94]]));
  assert.equal(outside.guidesX.includes(104), false);
  // An anchor snap nearer than the spacing rest still
  // wins: dragged to 57.4 beside the 36-56 neighbour the
  // flush anchor (1.4 away) beats repeating the gap at 66.
  const flush = snapPosition(57.4, 40, 18, 20, 2.2, undefined, 0, aspect,
    row([[6, 26], [36, 56]]));
  assert.deepEqual([flush.x, flush.guidesX], [56, [56]]);
  // A rotated layer repeats the gap by its visual box.
  const bar = { width: 30, height: 10, rotation: 90 };
  const vs = elementVisualSize(bar, aspect);
  const rotated = snapPosition(
    66 + 1.4 - (bar.width - vs.width) / 2, 45,
    bar.width, bar.height, 2.2, undefined, 90, aspect,
    row([[6, 26], [36, 56]]),
  );
  assert.ok(
    Math.abs(rotated.x + (bar.width - vs.width) / 2 - 66) < 0.01,
    JSON.stringify({ rotated, vs }),
  );
  assert.deepEqual(rotated.guidesX, [26, 36, 56, 66]);
});

test('owner verdict: typed X/Y/W/H lands exact, backdrop stays covering, layer never typed off stage', () => {
  const aspect = 16 / 9;
  const boat = { x: 60, y: 40, width: 30, height: 25 };
  // Exact typed placement and size, corner held.
  assert.deepEqual(elementTransformPatch(boat, 'x', 12.5, aspect), { x: 12.5, y: 40, width: 30, height: 25 });
  assert.deepEqual(elementTransformPatch(boat, 'y', 8.25, aspect), { x: 60, y: 8.25, width: 30, height: 25 });
  assert.equal(elementTransformPatch(boat, 'width', 35, aspect)?.width, 35);
  assert.equal(elementTransformPatch(boat, 'height', 20, aspect)?.height, 20);
  // Growth stops at the frame edge instead of cropping past it.
  assert.equal(elementTransformPatch(boat, 'width', 50, aspect)?.width, 40);
  assert.equal(elementTransformPatch(boat, 'height', 90, aspect)?.height, 60);
  assert.equal(elementTransformPatch(boat, 'width', 0, aspect)?.width, 1);
  // A deliberate bleed placement is allowed, but the layer
  // cannot be typed so far out that it is lost.
  assert.equal(elementTransformPatch(boat, 'x', -10, aspect)?.x, -10);
  assert.equal(elementTransformPatch(boat, 'x', -80, aspect)?.x, -29);
  assert.equal(elementTransformPatch(boat, 'x', 140, aspect)?.x, 99);
  // Already bleeding past the right edge: shrink works,
  // growing further out does not.
  const bleed = { x: 85, y: 40, width: 30, height: 25 };
  assert.equal(elementTransformPatch(bleed, 'width', 45, aspect)?.width, 30);
  assert.equal(elementTransformPatch(bleed, 'width', 12, aspect)?.width, 12);
  // Frame-covering backdrop: typed shrink/position can never
  // bare the frame; overscan growth re-settles covering.
  const backdrop = { x: 0, y: 0, width: 100, height: 100 };
  assert.equal(elementTransformPatch(backdrop, 'width', 80, aspect)?.width, 100);
  assert.equal(elementTransformPatch(backdrop, 'height', 60, aspect)?.height, 100);
  assert.equal(elementTransformPatch(backdrop, 'x', 10, aspect)?.x, 0);
  const effect = { x: -1.5, y: -1.5, width: 103, height: 103 };
  assert.equal(elementTransformPatch(effect, 'x', -10, aspect)?.x, -3);
  assert.deepEqual(elementTransformPatch(effect, 'width', 110, aspect), { x: -1.5, y: -1.5, width: 110, height: 103 });
  // Rotated layer is judged by the box she sees: a 90-degree
  // bar typed wider grows along its visual length and stops
  // where its visual top reaches the frame; typed position
  // keeps 1% of the visual strip on stage, not the raw box.
  const bar = { x: 40, y: 40, width: 20, height: 10, rotation: 90 };
  const grown = elementTransformPatch(bar, 'width', 90, aspect);
  assert.ok(grown && grown.width > 50 && grown.width < 51, JSON.stringify(grown));
  const vs = elementVisualSize(bar, aspect);
  const moved = elementTransformPatch(bar, 'x', 140, aspect);
  assert.ok(moved && Math.abs(moved.x + (bar.width - vs.width) / 2 - 99) < 0.01, JSON.stringify({ moved, vs }));
  // Non-numeric input changes nothing.
  assert.equal(elementTransformPatch(boat, 'x', Number.NaN, aspect), null);
});

test('owner verdict: typed rotation lands exact, wraps into slider range, same rotate judgement', () => {
  const aspect = 16 / 9;
  const free = { x: 40, y: 40, width: 20, height: 15, rotation: 0 };
  // Exact fractional angle the 1-degree slider could not set,
  // centre untouched because the layer has room to turn.
  assert.deepEqual(typedRotationPatch(free, 12.5, aspect), { x: 40, y: 40, rotation: 12.5 });
  assert.deepEqual(typedRotationPatch(free, -33.25, aspect), { x: 40, y: 40, rotation: -33.25 });
  // Angles already inside the slider range are kept as typed,
  // including both ends.
  assert.equal(typedRotationPatch(free, 180, aspect)?.rotation, 180);
  assert.equal(typedRotationPatch(free, -180, aspect)?.rotation, -180);
  // Outside the range the orientation she asked for is kept by
  // wrapping, never stored where the slider shows it clamped.
  assert.equal(typedRotationPatch(free, 270, aspect)?.rotation, -90);
  assert.equal(typedRotationPatch(free, -270, aspect)?.rotation, 90);
  assert.equal(typedRotationPatch(free, 360, aspect)?.rotation, 0);
  assert.equal(typedRotationPatch(free, 540, aspect)?.rotation, 180);
  assert.equal(typedRotationPatch(free, 181, aspect)?.rotation, -179);
  // Same judgement as the slider: an object near the edge
  // slides the minimum needed to stay inside when typed to
  // turn, and a frame-covering layer stays covering.
  const edge = { x: 72, y: 72, width: 25, height: 20, rotation: 0 };
  const turned = typedRotationPatch(edge, 405, aspect);
  assert.equal(turned?.rotation, 45);
  assert.ok(turned && (turned.x < edge.x || turned.y < edge.y), JSON.stringify(turned));
  const vs = elementVisualSize({ width: edge.width, height: edge.height, rotation: 45 }, aspect);
  assert.ok(turned && turned.x + edge.width / 2 + vs.width / 2 <= 100.05, JSON.stringify({ turned, vs }));
  const typedBackdrop = typedRotationPatch({ x: 0, y: 0, width: 100, height: 100, rotation: 0 }, 15, aspect);
  assert.equal(typedBackdrop?.rotation, 15);
  assert.ok((typedBackdrop?.width ?? 0) > 140, JSON.stringify(typedBackdrop));
  // Non-numeric input changes nothing.
  assert.equal(typedRotationPatch(free, Number.NaN, aspect), null);
  assert.equal(typedRotationPatch(free, Number.POSITIVE_INFINITY, aspect), null);
});

test('owner verdict: rotating a backdrop scales it to keep every frame corner covered, placement paths keep it covered', () => {
  // A 100x100 backdrop turned 15° bared all four frame corners
  // at every position — overscan position alone cannot cover a
  // rotated rectangle — in landscape, vertical, square and
  // portrait projects alike. The rotate patch now scales the
  // covering layer up about its centre by exactly what the
  // corners need, and drag/align/nudge/duplicate/typed paths
  // keep that coverage instead of shrinking or sliding it bare.
  const covers = (
    el: { x: number; y: number; width: number; height: number; rotation?: number },
    aspect: number,
  ) => {
    const rad = ((el.rotation ?? 0) * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const cx = ((el.x + el.width / 2) / 100) * aspect;
    const cy = (el.y + el.height / 2) / 100;
    const hw = (el.width / 100) * aspect / 2;
    const hh = el.height / 200;
    return [[0, 0], [aspect, 0], [0, 1], [aspect, 1]].every(([px, py]) => {
      const dx = px - cx;
      const dy = py - cy;
      return Math.abs(dx * cos + dy * sin) <= hw + 0.001
        && Math.abs(-dx * sin + dy * cos) <= hh + 0.001;
    });
  };
  for (const aspect of [16 / 9, 9 / 16, 1, 4 / 5]) {
    const bg = { x: 0, y: 0, width: 100, height: 100, rotation: 0 };
    const patch = rotateElementPatch(bg, 15, aspect);
    const turned = { ...bg, ...patch };
    assert.ok(covers(turned, aspect), `${aspect} ${JSON.stringify(turned)}`);
    assert.ok(Math.abs(turned.x + turned.width / 2 - 50) < 0.01, JSON.stringify(turned));
    assert.ok(Math.abs(turned.y + turned.height / 2 - 50) < 0.01, JSON.stringify(turned));
    // The slider walks degree by degree; coverage holds at the
    // end of the walk, not only for a typed jump.
    let walked: typeof turned = { ...bg };
    for (let angle = 1; angle <= 15; angle++) {
      walked = { ...walked, ...rotateElementPatch(walked, angle, aspect) };
    }
    assert.ok(covers(walked, aspect), `${aspect} walk ${JSON.stringify(walked)}`);
    // Dragging preserves the enlarged size and stops where a
    // corner would bare; align/nudge/duplicate likewise, and
    // align/typed X move only their own axis.
    const dragged = { ...turned, ...clampElementBounds(30, 30, turned.width, turned.height, undefined, 15, aspect) };
    assert.equal(dragged.width, turned.width);
    assert.ok(covers(dragged, aspect), `${aspect} drag ${JSON.stringify(dragged)}`);
    for (const mode of ['left', 'right', 'top', 'bottom', 'center-h', 'center-v'] as const) {
      const aligned = { ...turned, ...alignElementPosition(turned, mode, aspect) };
      assert.ok(covers(aligned, aspect), `${aspect} align ${mode} ${JSON.stringify(aligned)}`);
      if (mode === 'left' || mode === 'right' || mode === 'center-h') assert.equal(aligned.y, turned.y);
      else assert.equal(aligned.x, turned.x);
    }
    const nudged = { ...turned, ...nudgeElementPosition(turned, 3, 3, aspect) };
    assert.ok(covers(nudged, aspect), `${aspect} nudge ${JSON.stringify(nudged)}`);
    const copy = { ...turned, ...duplicateElementPosition(turned, aspect) };
    assert.ok(covers(copy, aspect), `${aspect} duplicate ${JSON.stringify(copy)}`);
    const typedX = elementTransformPatch(turned, 'x', 0, aspect);
    assert.ok(typedX && covers({ ...turned, ...typedX }, aspect), `${aspect} typed x ${JSON.stringify(typedX)}`);
    assert.equal(typedX?.y, turned.y);
    const typedW = elementTransformPatch(turned, 'width', 100, aspect);
    assert.ok(typedW && covers({ ...turned, ...typedW }, aspect), `${aspect} typed w ${JSON.stringify(typedW)}`);
    const typedH = elementTransformPatch(turned, 'height', 80, aspect);
    assert.ok(typedH && covers({ ...turned, ...typedH }, aspect), `${aspect} typed h ${JSON.stringify(typedH)}`);
    // Alt centre-resize at the same size does not shrink it
    // back under the old 120 cap.
    const centred = centreResizeBounds(turned, turned.width, turned.height, 15, aspect);
    assert.equal(centred.width, turned.width);
    assert.equal(centred.height, turned.height);
    // A half turn needs no scale-up, and turning back to 0
    // keeps the enlarged size covering rather than baring.
    assert.deepEqual(rotateElementPatch(bg, 180, aspect), { x: 0, y: 0, rotation: 180 });
    const back = { ...turned, ...rotateElementPatch(turned, 0, aspect) };
    assert.ok(covers(back, aspect), `${aspect} back ${JSON.stringify(back)}`);
    // An already-bare rotated backdrop is repaired by typing
    // the same angle again.
    const repaired = typedRotationPatch({ ...bg, rotation: 15 }, 15, aspect);
    assert.ok(repaired && covers({ ...bg, ...repaired }, aspect), `${aspect} repair ${JSON.stringify(repaired)}`);
  }
  // Controls: an ordinary object with room to turn does not
  // resize, and a 100-wide ground band is not scaled up.
  assert.deepEqual(
    rotateElementPatch({ x: 40, y: 40, width: 20, height: 15, rotation: 0 }, 30, 16 / 9),
    { x: 40, y: 40, rotation: 30 },
  );
  const band = rotateElementPatch({ x: 0, y: 88, width: 100, height: 12, rotation: 0 }, 10, 16 / 9);
  assert.equal(band.width, undefined);
  assert.equal(band.x, 0);
});

test('owner verdict: typed opacity lands exact below the old slider floor, clamped to the visible range', () => {
  // Exact percents the 20-100% slider in 5% steps could not
  // set — including the faint values generated layers already
  // carry (9-18%), which the old slider showed clamped at its
  // floor and jumped away from on the first drag.
  assert.deepEqual(typedOpacityPatch(12.5), { opacity: 0.125 });
  assert.deepEqual(typedOpacityPatch(37), { opacity: 0.37 });
  assert.deepEqual(typedOpacityPatch(9), { opacity: 0.09 });
  assert.deepEqual(typedOpacityPatch(99.75), { opacity: 0.9975 });
  // Both ends of the visible range are reachable exactly.
  assert.deepEqual(typedOpacityPatch(0), { opacity: 0 });
  assert.deepEqual(typedOpacityPatch(100), { opacity: 1 });
  // Outside the range clamps to the end she pointed past,
  // never stored where the slider would show it clamped.
  assert.deepEqual(typedOpacityPatch(140), { opacity: 1 });
  assert.deepEqual(typedOpacityPatch(-20), { opacity: 0 });
  // Non-numeric input changes nothing.
  assert.equal(typedOpacityPatch(Number.NaN), null);
  assert.equal(typedOpacityPatch(Number.POSITIVE_INFINITY), null);
});

test('owner verdict: typed text scale lands exact beyond the old slider range, clamped to the visible range', () => {
  // Generated typography already lives outside the old
  // 14-64px slider: headlines 76-128px, counters 110px, a
  // question mark at 230px, decorative rules at 10px, and
  // fractional headline sizes from the world scale. The old
  // slider showed all of those clamped at an end and jumped
  // the layer to 14 or 64 on the first drag.
  assert.deepEqual(typedFontSizePatch(104), { fontSize: 104 });
  assert.deepEqual(typedFontSizePatch(230), { fontSize: 230 });
  assert.deepEqual(typedFontSizePatch(10), { fontSize: 10 });
  assert.deepEqual(typedFontSizePatch(69.92), { fontSize: 69.92 });
  assert.deepEqual(typedFontSizePatch(12.5), { fontSize: 12.5 });
  // Both ends of the visible range are reachable exactly.
  assert.deepEqual(typedFontSizePatch(8), { fontSize: 8 });
  assert.deepEqual(typedFontSizePatch(240), { fontSize: 240 });
  // Outside the range clamps to the end she pointed past,
  // never stored where the slider would show it clamped,
  // and never zero or negative text.
  assert.deepEqual(typedFontSizePatch(400), { fontSize: 240 });
  assert.deepEqual(typedFontSizePatch(0), { fontSize: 8 });
  assert.deepEqual(typedFontSizePatch(-20), { fontSize: 8 });
  // Non-numeric input changes nothing.
  assert.equal(typedFontSizePatch(Number.NaN), null);
  assert.equal(typedFontSizePatch(Number.POSITIVE_INFINITY), null);
});

test('owner verdict: typed motion timing lands exact beyond the old slider ranges, exit duration editable at last', () => {
  // Motion timing was slider-only, and the sliders did not
  // cover the values generation itself produces: entrances
  // fitted to the 0.18s floor (slider floor 0.2s), loop
  // speeds of 0.24-0.45x on living objects (slider floor
  // 0.5x, shown rounded to one decimal), start delays on the
  // spoken word (1.37s shown as 1.4s, first drag snapped to
  // the 0.1s grid), and exit durations of 0.24-0.75s with
  // no Inspector control at all. Typed values land exactly,
  // fractional included, inside the range the renderer
  // actually honours.
  assert.deepEqual(typedAnimDurationPatch(0.18), { animDuration: 0.18 });
  assert.deepEqual(typedAnimDurationPatch(0.633), { animDuration: 0.633 });
  assert.deepEqual(typedAnimDurationPatch(2.5), { animDuration: 2.5 });
  assert.deepEqual(typedAnimDurationPatch(0.05), { animDuration: 0.18 });
  assert.deepEqual(typedAnimDurationPatch(9), { animDuration: 2.5 });
  assert.deepEqual(typedLoopSpeedPatch(0.35), { loopSpeed: 0.35 });
  assert.deepEqual(typedLoopSpeedPatch(0.267), { loopSpeed: 0.267 });
  assert.deepEqual(typedLoopSpeedPatch(2.5), { loopSpeed: 2.5 });
  // The renderer floors loop speed at 0.25x; typing below it
  // clamps there instead of storing a speed never played.
  assert.deepEqual(typedLoopSpeedPatch(0.1), { loopSpeed: 0.25 });
  assert.deepEqual(typedLoopSpeedPatch(9), { loopSpeed: 2.5 });
  // Start delay is the spoken-word cue: exact inside the
  // scene, never typed past the cut it must arrive before.
  assert.deepEqual(typedDelayPatch(1.37, 4), { delay: 1.37 });
  assert.deepEqual(typedDelayPatch(0, 4), { delay: 0 });
  assert.deepEqual(typedDelayPatch(3.9, 4), { delay: 3.9 });
  assert.deepEqual(typedDelayPatch(9, 4), { delay: 4 });
  assert.deepEqual(typedDelayPatch(-1, 4), { delay: 0 });
  assert.equal(typedDelayPatch(1, 0), null);
  // Exit duration ends at the cut and the renderer caps it
  // at 40% of the scene, so the typed range is that cap:
  // a grief exit of 0.75s in a 4s scene is exact, typing
  // 2s in a 2s scene lands on the 0.8s the render plays.
  assert.deepEqual(typedExitDurationPatch(0.75, 4), { exitDuration: 0.75 });
  assert.deepEqual(typedExitDurationPatch(0.267, 4), { exitDuration: 0.267 });
  assert.deepEqual(typedExitDurationPatch(2, 2), { exitDuration: 0.8 });
  assert.deepEqual(typedExitDurationPatch(0.05, 4), { exitDuration: 0.2 });
  assert.equal(typedExitDurationPatch(0.5, 0), null);
  // Non-numeric input changes nothing.
  assert.equal(typedAnimDurationPatch(Number.NaN), null);
  assert.equal(typedLoopSpeedPatch(Number.POSITIVE_INFINITY), null);
  assert.equal(typedDelayPatch(Number.NaN, 4), null);
  assert.equal(typedExitDurationPatch(Number.NaN, 4), null);
});
