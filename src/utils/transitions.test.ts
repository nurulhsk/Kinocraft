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
  transitionLayerCss,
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
  // No transition chosen = clean cut, never a silent dissolve (owner verdict).
  assert.equal(normalizeTransitionType(undefined), 'cut');
  assert.equal(getTransitionDuration({ transition: undefined as never }), 0);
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
  // Outgoing stays full underneath; incoming alpha alone blends.
  assert.equal(dissolveMid.outgoing.opacity, 1);
  assert.ok(Math.abs(dissolveMid.incoming.opacity - 0.5) < 0.01);

  const slideMid = computeBridgeTransitionFrames('slide', 0.5);
  assert.ok(slideMid.outgoing.translateXPct < -40);
  assert.ok(slideMid.incoming.translateXPct > 40);

  const pushUpMid = computeBridgeTransitionFrames('slide-up', 0.5);
  assert.ok(pushUpMid.outgoing.translateYPct < -40);
  assert.ok(pushUpMid.incoming.translateYPct > 40);

  const zoomMid = computeBridgeTransitionFrames('zoom', 0.5);
  // Gentle zoom only (owner: too much zoom): mid-bridge scales stay near 1.
  assert.ok(zoomMid.outgoing.scale > 1 && zoomMid.outgoing.scale < 1.05);
  // Incoming never below full-bleed: scale < 1 exposes empty stage.
  assert.ok(zoomMid.incoming.scale >= 1 && zoomMid.incoming.scale <= 1.05);

  const wipeMid = computeBridgeTransitionFrames('wipe', 0.5);
  assert.ok(Math.abs(wipeMid.incoming.clipInsetRightPct - 50) < 1);

  const blurMid = computeBridgeTransitionFrames('blur-dissolve', 0.5);
  assert.ok(blurMid.outgoing.blurPx > 5);
  assert.ok(blurMid.incoming.blurPx > 5);

  const dipMid = computeBridgeTransitionFrames('dip-black', 0.5);
  assert.equal(dipMid.blackOverlayOpacity, 0);
  assert.equal(dipMid.outgoing.opacity, 0);
  assert.equal(dipMid.incoming.opacity, 0);

  const cutStart = computeBridgeTransitionFrames('cut', 0.1);
  assert.equal(cutStart.outgoing.opacity, 0);
  assert.equal(cutStart.incoming.opacity, 1);
});

test('malformed transition keys and progress are safe',()=>{for(const value of ['constructor','__proto__','toString']){assert.equal(normalizeTransitionType(value as Parameters<typeof normalizeTransitionType>[0]),'cut');}assert.deepEqual(computeBridgeTransitionFrames('dissolve',NaN),computeBridgeTransitionFrames('dissolve',0));});

test('spatial bridges ease in/out on a sine curve: no stuck quarter, no mid-bridge lurch', () => {
  const travel = (transition: 'slide' | 'slide-up' | 'wipe', p: number) => {
    const { incoming } = computeBridgeTransitionFrames(transition, p);
    if (transition === 'wipe') return 100 - incoming.clipInsetRightPct;
    return 100 - Math.abs(transition === 'slide' ? incoming.translateXPct : incoming.translateYPct);
  };
  for (const transition of ['slide', 'slide-up', 'wipe'] as const) {
    assert.equal(travel(transition, 0), 0);
    assert.equal(travel(transition, 1), 100);
    // Sine: moving by the quarter (quint had travelled <1% there —
    // stuck, then a rush), halfway at the midpoint, settled by 3/4.
    assert.ok(travel(transition, 0.25) > 10 && travel(transition, 0.25) < 20, `${transition} quarter travel`);
    assert.ok(Math.abs(travel(transition, 0.5) - 50) < 0.01);
    assert.ok(travel(transition, 0.75) > 80 && travel(transition, 0.75) < 90, `${transition} three-quarter travel`);
    const frames = 30; // 0.5s bridge at 60fps
    let prev = 0;
    let prevStep: number | null = null;
    for (let f = 1; f <= frames; f++) {
      const value = travel(transition, f / frames);
      const step = value - prev;
      assert.ok(value >= prev, `${transition} travel must be monotonic`);
      assert.ok(step < 6, `${transition} per-frame step ${step}% too large`);
      if (prevStep !== null) {
        assert.ok(Math.abs(step - prevStep) < 1, `${transition} velocity must change gradually`);
      }
      if (f === 1 || f === frames) assert.ok(step < 1, `${transition} must start/end gently`);
      prev = value;
      prevStep = step;
    }
  }
});

test('cover transitions never dip to black: outgoing full underneath, incoming alpha blends', () => {
  // Compositing: result = incoming*a + outgoing*(1-a) only when the
  // outgoing frame itself is opaque. Fading both left s(1-s) of the
  // frame showing black behind — mid-dissolve 25% black.
  for (const transition of ['dissolve', 'blur-dissolve', 'zoom', 'slide', 'slide-up', 'wipe'] as const) {
    for (let f = 0; f < 60; f++) {
      const { outgoing, incoming, blackOverlayOpacity } =
        computeBridgeTransitionFrames(transition, f / 60);
      assert.equal(outgoing.opacity, 1, `${transition} outgoing must hold full at ${f}/60`);
      assert.equal(blackOverlayOpacity, 0);
      assert.ok(incoming.opacity >= 0 && incoming.opacity <= 1);
    }
    // Incoming alpha monotonic across the 60fps bridge.
    let prev = -1;
    for (let f = 0; f <= 60; f++) {
      const { incoming } = computeBridgeTransitionFrames(transition, f / 60);
      assert.ok(incoming.opacity >= prev - 1e-9, `${transition} incoming alpha must not reverse`);
      prev = incoming.opacity;
    }
  }
});

test('dip-black brightness is the dip curve once, not squared by an overlay', () => {
  // Composited brightness over the near-black stage is
  // max(out,in) * (1 - overlay). With scene fade AND overlay both
  // carrying the curve it was (1-ease)^2: 25% bright at the quarter
  // point and near-black for ~31% of the bridge — a dead hold.
  const brightness = (p: number) => {
    const f = computeBridgeTransitionFrames('dip-black', p);
    return Math.max(f.outgoing.opacity, f.incoming.opacity) * (1 - f.blackOverlayOpacity);
  };
  assert.equal(brightness(0), 1);
  assert.ok(Math.abs(brightness(0.25) - 0.5) < 0.01, 'quarter point half bright');
  assert.equal(brightness(0.5), 0);
  assert.ok(Math.abs(brightness(0.75) - 0.5) < 0.01, 'three-quarter half bright');
  assert.equal(brightness(1), 1);
  // Symmetric, monotone each half, brief near-black, gentle 60fps steps.
  let nearBlack = 0;
  let prev = brightness(0);
  for (let f = 1; f <= 60; f++) {
    const b = brightness(f / 60);
    assert.ok(Math.abs(b - brightness(1 - f / 60)) < 1e-9, 'dip must be symmetric');
    if (f <= 30) assert.ok(b <= prev + 1e-9, 'first half only darkens');
    else assert.ok(b >= prev - 1e-9, 'second half only brightens');
    assert.ok(Math.abs(b - prev) < 0.06, `per-frame brightness step ${Math.abs(b - prev)}`);
    if (b < 0.05) nearBlack++;
    prev = b;
  }
  assert.ok(nearBlack / 60 < 0.2, `near-black ${(nearBlack / 60 * 100).toFixed(0)}% of bridge is a hold, not a dip`);
  // Only one scene visible at a time; swap happens at full black.
  for (let f = 0; f <= 60; f++) {
    const fr = computeBridgeTransitionFrames('dip-black', f / 60);
    assert.ok(fr.outgoing.opacity === 0 || fr.incoming.opacity === 0);
  }
});

test('bridge never eats the incoming scene: capped at 45% so the scene reaches full presence', () => {
  // A 0.9s bridge into a 0.8s caption scene used to mean the scene
  // never became fully present before the next scene started.
  assert.ok(getTransitionDuration({ transition: 'dissolve', transitionDuration: 0.9, duration: 0.8 }) <= 0.36);
  assert.ok(getTransitionDuration({ transition: 'dip-black', duration: 1.2 }) <= 0.54);
  // Long scenes keep their chosen/default duration untouched.
  assert.equal(getTransitionDuration({ transition: 'slide', transitionDuration: 0.6, duration: 4.5 }), 0.6);
  assert.equal(getTransitionDuration({ transition: 'dissolve', duration: 4 }), 0.55);
  // Invariant across scene lengths and transitions: at least 55%
  // of every scene is fully present, bridge on the 60fps grid.
  for (const transition of ['dissolve', 'slide', 'zoom', 'wipe', 'slide-up', 'blur-dissolve', 'dip-black'] as const) {
    for (const duration of [0.4, 0.6, 0.9, 1.2, 2, 3.5, 12]) {
      const bridge = getTransitionDuration({ transition, transitionDuration: 1.5, duration });
      assert.ok(bridge <= duration * 0.45 + 1e-9, `${transition} bridge ${bridge} eats ${duration}s scene`);
      assert.ok(duration - bridge >= duration * 0.55 - 1e-9);
    }
  }
  // No duration known (legacy callers): previous clamping stands.
  assert.equal(getTransitionDuration({ transition: 'zoom', transitionDuration: 4.2 }), 1.5);
});

test('preview layer CSS carries the whole frame: first-scene intro matches export', () => {
  // The intro used to render opacity+scale only in preview while
  // export composited the full incoming frame over black: slide /
  // slide-up / wipe intros sat static and fully present in preview
  // (85% off-frame / clipped in export at quarter progress) and a
  // blur intro previewed sharp. Every layer now goes through the
  // one helper, so no channel of the frame can be dropped.
  const at = (t: Parameters<typeof computeBridgeTransitionFrames>[0], p: number) =>
    transitionLayerCss(computeBridgeTransitionFrames(t, p).incoming);
  assert.match(at('slide', 0.25).transform ?? '', /translateX\(85\.36%\)/);
  assert.match(at('slide-up', 0.25).transform ?? '', /translateY\(85\.36%\)/);
  assert.equal(at('wipe', 0.25).clipPath, 'inset(0 85.36% 0 0)');
  assert.match(at('blur-dissolve', 0.25).filter ?? '', /blur\(10\.24px\)/);
  assert.ok(Math.abs(at('dissolve', 0.25).opacity - 0.1464) < 1e-3);
  assert.equal(at('dip-black', 0.25).opacity, 0);
  // Settled frame is clean: no leftover transform/filter/clip.
  for (const t of ['dissolve', 'slide', 'zoom', 'wipe', 'slide-up', 'blur-dissolve', 'dip-black'] as const) {
    const settled = at(t, 1);
    assert.equal(settled.opacity, 1, t);
    assert.equal(settled.transform, undefined, t);
    assert.equal(settled.filter, undefined, t);
    assert.equal(settled.clipPath, undefined, t);
    // No channel is ever dropped mid-bridge either.
    for (let f = 0; f <= 60; f++) {
      const frame = computeBridgeTransitionFrames(t, f / 60).incoming;
      const css = transitionLayerCss(frame);
      assert.equal(css.opacity, frame.opacity, t);
      if (Math.abs(frame.translateXPct) > 0.01) assert.match(css.transform ?? '', /translateX/, t);
      if (Math.abs(frame.translateYPct) > 0.01) assert.match(css.transform ?? '', /translateY/, t);
      if (frame.blurPx > 0.05) assert.match(css.filter ?? '', /blur/, t);
      if (frame.clipInsetRightPct > 0.05) assert.match(css.clipPath ?? '', /inset/, t);
    }
  }
});

test('no bridge layer ever scales below full-bleed (empty background must not show)', () => {
  // Owner 2026-12-24: the main frame zooming/squeezing out
  // revealed the bare stage behind it. Every layer of every
  // transition, at every progress, stays scale >= 1; slide
  // layers together always cover the full width/height.
  for (const t of ['dissolve', 'slide', 'zoom', 'wipe', 'slide-up', 'blur-dissolve', 'dip-black', 'cut'] as const) {
    for (let f = 0; f <= 120; f++) {
      const { outgoing, incoming } = computeBridgeTransitionFrames(t, f / 120);
      assert.ok(outgoing.scale >= 1, `${t} outgoing scale ${outgoing.scale} at ${f / 120}`);
      assert.ok(incoming.scale >= 1, `${t} incoming scale ${incoming.scale} at ${f / 120}`);
      if (t === 'slide' && f < 120) assert.ok(Math.abs(incoming.translateXPct - outgoing.translateXPct - 100) < 1e-9, 'slide pair covers width');
      if (t === 'slide-up' && f < 120) assert.ok(Math.abs(incoming.translateYPct - outgoing.translateYPct - 100) < 1e-9, 'slide-up pair covers height');
    }
  }
});
