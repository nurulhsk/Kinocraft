import assert from 'node:assert/strict';
import test from 'node:test';
import type { Scene } from '../types/studio';
import {
  computeBridgeTransitionFrames,
  getSceneBridges,
  getTransitionDuration,
  getTransitionLabel,
  normalizeTransitionType,
  resolveInspectorBridge,
  TRANSITION_GALLERY_ITEMS,
} from './transitions';

const MOCK_SCENES: Scene[] = [
  {
    id: 's1',
    title: 'Hook',
    duration: 4,
    backgroundType: 'solid',
    backgroundColor: '#12151C',
    transition: 'fade',
    caption: 'Scene 1',
    elements: [],
  },
  {
    id: 's2',
    title: 'Proof',
    duration: 4.5,
    backgroundType: 'solid',
    backgroundColor: '#19202D',
    transition: 'slide',
    transitionDuration: 0.6,
    caption: 'Scene 2',
    elements: [],
  },
  {
    id: 's3',
    title: 'CTA',
    duration: 3.5,
    backgroundType: 'solid',
    backgroundColor: '#0E1218',
    transition: 'zoom',
    caption: 'Scene 3',
    elements: [],
  },
];

test('TRANSITION_GALLERY_ITEMS defines 8 distinct visual transitions including Dissolve, Slide, and Zoom', () => {
  assert.equal(TRANSITION_GALLERY_ITEMS.length, 8);
  const ids = new Set(TRANSITION_GALLERY_ITEMS.map((item) => item.id));
  assert.equal(ids.size, 8);
  assert.ok(ids.has('dissolve'));
  assert.ok(ids.has('slide'));
  assert.ok(ids.has('zoom'));
  assert.ok(ids.has('wipe'));
  assert.ok(ids.has('slide-up'));
  assert.ok(ids.has('blur-dissolve'));
  assert.ok(ids.has('dip-black'));
  assert.ok(ids.has('cut'));
});

test('normalizeTransitionType maps legacy fade to dissolve and getTransitionDuration clamps cleanly', () => {
  assert.equal(normalizeTransitionType('fade'), 'dissolve');
  assert.equal(normalizeTransitionType('slide'), 'slide');
  assert.equal(getTransitionLabel('fade'), 'Dissolve');
  assert.equal(getTransitionDuration({ transition: 'cut', transitionDuration: 0.9 }), 0);
  assert.equal(getTransitionDuration({ transition: 'slide', transitionDuration: 0.6 }), 0.6);
  assert.equal(getTransitionDuration({ transition: 'zoom', transitionDuration: 4.2 }), 1.5);
  assert.equal(getTransitionDuration({ transition: 'dissolve', transitionDuration: 0.05 }), 0.2);
});

test('getSceneBridges lists every adjacent two-scene bridge mapped to the incoming scene', () => {
  const bridges = getSceneBridges(MOCK_SCENES);
  assert.equal(bridges.length, 2);

  assert.equal(bridges[0].fromSceneIndex, 0);
  assert.equal(bridges[0].toSceneIndex, 1);
  assert.equal(bridges[0].transition, 'slide');
  assert.equal(bridges[0].duration, 0.6);

  assert.equal(bridges[1].fromSceneIndex, 1);
  assert.equal(bridges[1].toSceneIndex, 2);
  assert.equal(bridges[1].transition, 'zoom');
  assert.equal(bridges[1].duration, 0.55);

  assert.equal(getSceneBridges([MOCK_SCENES[0]]).length, 0);
});

test('resolveInspectorBridge selects outgoing bridge on Scene 1, supports In/Out on middle scenes, and respects focused bridge', () => {
  const onFirst = resolveInspectorBridge(MOCK_SCENES, 0);
  assert.ok(onFirst);
  assert.equal(onFirst.bridge.fromSceneIndex, 0);
  assert.equal(onFirst.bridge.toSceneIndex, 1);
  assert.equal(onFirst.direction, 'out');
  assert.equal(onFirst.hasIncomingBridge, false);
  assert.equal(onFirst.hasOutgoingBridge, true);

  const onMiddleIn = resolveInspectorBridge(MOCK_SCENES, 1, { preferredDirection: 'in' });
  assert.ok(onMiddleIn);
  assert.equal(onMiddleIn.bridge.toSceneIndex, 1);
  assert.equal(onMiddleIn.hasIncomingBridge, true);
  assert.equal(onMiddleIn.hasOutgoingBridge, true);

  const onMiddleOut = resolveInspectorBridge(MOCK_SCENES, 1, { preferredDirection: 'out' });
  assert.ok(onMiddleOut);
  assert.equal(onMiddleOut.bridge.fromSceneIndex, 1);
  assert.equal(onMiddleOut.bridge.toSceneIndex, 2);
  assert.equal(onMiddleOut.direction, 'out');

  const focusedExplicit = resolveInspectorBridge(MOCK_SCENES, 0, { focusedBridgeToIndex: 2 });
  assert.ok(focusedExplicit);
  assert.equal(focusedExplicit.bridge.fromSceneIndex, 1);
  assert.equal(focusedExplicit.bridge.toSceneIndex, 2);

  assert.equal(resolveInspectorBridge([MOCK_SCENES[0]], 0), null);
});

test('computeBridgeTransitionFrames produces distinct outgoing and incoming frames for each transition', () => {
  const dissolveMid = computeBridgeTransitionFrames('dissolve', 0.5);
  assert.ok(Math.abs(dissolveMid.outgoing.opacity - 0.5) < 0.01);
  assert.ok(Math.abs(dissolveMid.incoming.opacity - 0.5) < 0.01);

  const slideMid = computeBridgeTransitionFrames('slide', 0.5);
  assert.ok(slideMid.outgoing.translateXPct < -40);
  assert.ok(slideMid.incoming.translateXPct > 40);

  const pushUpMid = computeBridgeTransitionFrames('slide-up', 0.5);
  assert.ok(pushUpMid.outgoing.translateYPct < -40);
  assert.ok(pushUpMid.incoming.translateYPct > 40);

  const zoomMid = computeBridgeTransitionFrames('zoom', 0.5);
  assert.ok(zoomMid.outgoing.scale > 1.05);
  assert.ok(zoomMid.incoming.scale < 1);

  const wipeMid = computeBridgeTransitionFrames('wipe', 0.5);
  assert.ok(Math.abs(wipeMid.incoming.clipInsetRightPct - 50) < 1);

  const blurMid = computeBridgeTransitionFrames('blur-dissolve', 0.5);
  assert.ok(blurMid.outgoing.blurPx > 5);
  assert.ok(blurMid.incoming.blurPx > 5);

  const dipMid = computeBridgeTransitionFrames('dip-black', 0.5);
  assert.ok(dipMid.blackOverlayOpacity > 0.9);
  assert.equal(dipMid.outgoing.opacity, 0);
  assert.equal(dipMid.incoming.opacity, 0);

  const cutStart = computeBridgeTransitionFrames('cut', 0.1);
  assert.equal(cutStart.outgoing.opacity, 0);
  assert.equal(cutStart.incoming.opacity, 1);
});

test('malformed transition keys and progress are safe',()=>{for(const value of ['constructor','__proto__','toString']){assert.equal(normalizeTransitionType(value as Parameters<typeof normalizeTransitionType>[0]),'dissolve');}assert.deepEqual(computeBridgeTransitionFrames('dissolve',NaN),computeBridgeTransitionFrames('dissolve',0));});

test('spatial bridges ease in/out on a quint curve with no linear segment', () => {
  const travel = (transition: 'slide' | 'slide-up' | 'wipe', p: number) => {
    const { incoming } = computeBridgeTransitionFrames(transition, p);
    if (transition === 'wipe') return 100 - incoming.clipInsetRightPct;
    return 100 - Math.abs(transition === 'slide' ? incoming.translateXPct : incoming.translateYPct);
  };
  for (const transition of ['slide', 'slide-up', 'wipe'] as const) {
    assert.equal(travel(transition, 0), 0);
    assert.equal(travel(transition, 1), 100);
    // Quint: barely moving at the ends, halfway at the midpoint (not linear).
    assert.ok(travel(transition, 0.25) < 3, `${transition} should ease in gently`);
    assert.ok(Math.abs(travel(transition, 0.5) - 50) < 0.01);
    assert.ok(travel(transition, 0.75) > 97, `${transition} should settle gently`);
    const frames = 30; // 0.5s bridge at 60fps
    let prev = 0;
    let prevStep: number | null = null;
    for (let f = 1; f <= frames; f++) {
      const value = travel(transition, f / frames);
      const step = value - prev;
      assert.ok(value >= prev, `${transition} travel must be monotonic`);
      assert.ok(step < 16, `${transition} per-frame step ${step}% too large`);
      if (prevStep !== null) {
        assert.ok(Math.abs(step - prevStep) < 4, `${transition} velocity must change gradually`);
      }
      if (f === 1 || f === frames) assert.ok(step < 1, `${transition} must start/end gently`);
      prev = value;
      prevStep = step;
    }
  }
});
